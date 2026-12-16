import io
import json
import math
import wave
from pathlib import Path
from django.contrib import messages
from django.db import transaction
from django.http import JsonResponse, StreamingHttpResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.views.decorators.http import require_POST, require_GET
from .models import MeetingAudio
from .transcription import transcribe_audio_stream, transcribe_live_audio, prepare_live_model
from .vocabulary import apply_corrections
from .llm_correct import correct_transcript


def home(request):
    meetings = MeetingAudio.objects.order_by('-uploaded_at')
    return render(request,'transcription/home.html',{'meetings':meetings,'completed_count':meetings.filter(status='Completed').count(),'live_count':meetings.filter(status='Listening').count()})

@require_POST
def upload_audio(request):
    title = request.POST.get('title', '').strip()
    audio = request.FILES.get('audio_file')
    if not title or len(title) > 200:
        messages.error(request, 'Enter a meeting title (1–200 characters).')
    elif not audio or not audio.size:
        messages.error(request, 'Choose a non-empty audio file.')
    elif Path(audio.name).suffix.lower() not in {'.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.webm', '.wma', '.aiff', '.aif'}:
        messages.error(request, 'Choose a supported audio file (MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, WEBM, WMA or AIFF).')
    elif audio.size > 100 * 1024 * 1024:
        messages.error(request, 'Audio files must be 100 MB or smaller.')
    else:
        meeting = MeetingAudio.objects.create(title=title, audio_file=audio, status='Uploaded')
        messages.success(request, 'Audio uploaded. Click Generate Transcript to convert it to text.')
        return redirect('view_transcription', id=meeting.pk)
    return redirect('home')

def meeting_detail(request,id):
    return redirect('view_transcription',id=id)

@require_POST
def delete_meeting(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    if meeting.status=='Listening':
        messages.error(request,'Stop the live meeting before deleting it.')
    else:
        if meeting.audio_file:
            meeting.audio_file.delete(save=False)
        meeting.delete()
        messages.success(request,'Meeting deleted successfully.')
    return redirect('home')

@require_POST
def update_status(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    status=request.POST.get('status')
    if status in {'Uploaded','Completed','Failed'} and meeting.status!='Listening':
        meeting.status=status
        meeting.save(update_fields=['status'])
    return redirect('home')


def view_transcription(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    if request.method=='POST':
        if not meeting.audio_file or not meeting.audio_file.storage.exists(meeting.audio_file.name):
            return JsonResponse({'error':'Original audio file is unavailable.'},status=400)
        meeting.status='Processing'
        meeting.save(update_fields=['status'])
        def generate():
            parts=[]
            try:
                for event in transcribe_audio_stream(meeting.audio_file.path):
                    if event['type']=='segment': parts.append(event['text'])
                    yield json.dumps(event,ensure_ascii=False)+'\n'
                # CHANGE 1: fix names/terms, then optional general correction
                meeting.transcription=correct_transcript(apply_corrections(' '.join(parts).strip()))
                meeting.status='Completed'
                meeting.save(update_fields=['transcription','status'])
                yield json.dumps({'type':'done','message':'Transcription saved.'})+'\n'
            except Exception as exc:
                meeting.status='Failed'
                meeting.save(update_fields=['status'])
                yield json.dumps({'type':'error','message':str(exc)})+'\n'
        response=StreamingHttpResponse(generate(),content_type='application/x-ndjson')
        response['Cache-Control']='no-cache'
        return response
    return render(request,'transcription/transcription.html',{'meeting':meeting,'audio_available':bool(meeting.audio_file and meeting.audio_file.storage.exists(meeting.audio_file.name)), 'live_display': not meeting.audio_file and (meeting.status == 'Listening' or request.GET.get('live') == '1')})

@require_POST
def live_prepare(request):
    try:
        prepare_live_model()
    except Exception as exc:
        return JsonResponse({'error':f'Whisper could not load: {exc}'},status=500)
    return JsonResponse({'ready':True})

@require_POST
def live_start(request):
    title=request.POST.get('title','').strip()
    if not title or len(title)>200:
        return JsonResponse({'error':'Enter a meeting title (1–200 characters).'},status=400)
    meeting=MeetingAudio.objects.create(title=title,audio_file='',transcription='',status='Listening')
    return JsonResponse({'id':meeting.pk,'view_url':reverse('view_transcription',args=[meeting.pk]),'chunk_url':reverse('live_chunk',args=[meeting.pk]),'caption_url':reverse('live_caption',args=[meeting.pk]),'finish_url':reverse('live_finish',args=[meeting.pk])},status=201)

@require_POST
def live_chunk(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    if meeting.audio_file or meeting.status!='Listening':
        return JsonResponse({'error':'This live meeting is not listening.'},status=409)
    audio=request.FILES.get('audio')
    if not audio or audio.size>3_000_000:
        return JsonResponse({'error':'Missing or oversized audio chunk.'},status=400)
    data=audio.read()
    try:
        with wave.open(io.BytesIO(data),'rb') as wav:
            if wav.getnchannels()!=1 or wav.getsampwidth()!=2 or wav.getframerate()!=16000 or not 0<wav.getnframes()<=16000*12:
                raise ValueError('Invalid PCM format')
            duration=wav.getnframes()/16000
            if len(wav.readframes(wav.getnframes())) != wav.getnframes()*2:
                raise ValueError('Truncated PCM data')
    except (wave.Error,EOFError,ValueError):
        return JsonResponse({'error':'Expected mono 16 kHz PCM WAV.'},status=400)
    language=request.POST.get('language') or None
    if language not in (None,'en','hi','mr'):
        return JsonResponse({'error':'Unsupported language selection.'},status=400)
    try:
        trim_start=float(request.POST.get('trim_start','0'))
        trim_end=float(request.POST.get('trim_end','0'))
        if not all(math.isfinite(x) and 0 <= x <= 1 for x in (trim_start,trim_end)) or trim_start+trim_end >= duration:
            raise ValueError('Invalid window boundaries')
    except (TypeError,ValueError):
        return JsonResponse({'error':'Invalid audio window boundaries.'},status=400)
    try:
        text=transcribe_live_audio(io.BytesIO(data),language,trim_start=trim_start,
                                   trim_end=trim_end,duration=duration,
                                   previous_text=meeting.transcription or '')
    except Exception as exc:
        return JsonResponse({'error':f'Transcription failed: {exc}'},status=500)
    # CHANGE 2: fix names/terms before saving
    text=apply_corrections(text)
    # Browser sends chunks sequentially. Never overwrite earlier saved speech.
    with transaction.atomic():
        meeting.refresh_from_db()
        if meeting.status!='Listening':
            return JsonResponse({'error':'Meeting already stopped.'},status=409)
        if text:
            meeting.transcription=' '.join(filter(None,[(meeting.transcription or '').strip(),text]))
            meeting.save(update_fields=['transcription'])
    return JsonResponse({'text':text,'status':meeting.status})

@require_POST
def live_caption(request,id):
    # Final browser recognition results only. Offsets make retries idempotent.
    text=request.POST.get('text','').strip()
    try:
        offset=int(request.POST.get('offset','-1'))
    except ValueError:
        offset=-1
    if not text or len(text)>20000 or offset<0:
        return JsonResponse({'error':'Invalid caption or offset.'},status=400)
    # CHANGE 3: fix names/terms before saving
    text=apply_corrections(text)
    with transaction.atomic():
        meeting=get_object_or_404(MeetingAudio,id=id)
        if meeting.audio_file or meeting.status!='Listening':
            return JsonResponse({'error':'This live meeting is not listening.'},status=409)
        previous=meeting.transcription or ''
        addition=(' ' if offset else '')+text
        if offset==len(previous):
            meeting.transcription=previous+addition
            meeting.save(update_fields=['transcription'])
        elif offset>len(previous) or previous[offset:offset+len(addition)]!=addition:
            return JsonResponse({'error':'Caption sequence mismatch.'},status=409)
    return JsonResponse({'saved':True,'next_offset':offset+len(addition)})

@require_POST
def live_finish(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    if meeting.audio_file:
        return JsonResponse({'error':'Not a live meeting.'},status=400)
    if meeting.status=='Listening':
        # CHANGE 4: optional general correction of the whole transcript on Stop & Save
        failed=request.POST.get('failed')=='1'
        if not failed and (meeting.transcription or '').strip():
            meeting.transcription=correct_transcript(meeting.transcription)
        meeting.status='Failed' if failed else ('Completed' if (meeting.transcription or '').strip() else 'No speech detected')
        meeting.save(update_fields=['status','transcription'])
    return JsonResponse({'status':meeting.status})

@require_GET
def live_status(request,id):
    meeting=get_object_or_404(MeetingAudio,id=id)
    response=JsonResponse({'status':meeting.status,'transcription':meeting.transcription or ''})
    response['Cache-Control']='no-store'
    return response