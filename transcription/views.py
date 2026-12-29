import hashlib

#user updation
from django.db import models
from django.core.paginator import Paginator
from .models import MeetingAudio


from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from django.http import HttpResponse, JsonResponse
from .tasks import transcribe_meeting


def _uploaded_audio_hash(audio_file):
    """Hash an incoming upload without consuming it for Django's FileField."""
    digest = hashlib.sha256()
    for chunk in audio_file.chunks():
        digest.update(chunk)
    audio_file.seek(0)
    return digest.hexdigest()


def _find_existing_audio(audio_hash):
    """Find an existing meeting containing identical audio bytes."""
    for meeting in MeetingAudio.objects.exclude(audio_file='').order_by('id'):
        try:
            digest = hashlib.sha256()
            with meeting.audio_file.open('rb') as existing_file:
                for chunk in iter(lambda: existing_file.read(1024 * 1024), b''):
                    digest.update(chunk)
            if digest.hexdigest() == audio_hash:
                return meeting
        except (FileNotFoundError, OSError):
            continue

    return None


# Display Home Page and Meeting History
def home(request):

    meetings = MeetingAudio.objects.all().order_by('-uploaded_at')
    page_obj = Paginator(
        meetings,
        10
    ).get_page(request.GET.get('page', 1))

    completed_count = MeetingAudio.objects.filter(
        status='Completed'
    ).count()

    context = {
        'meetings': page_obj.object_list,
        'page_obj': page_obj,
        'total_meetings': MeetingAudio.objects.count(),
        'completed_count': completed_count
    }

    return render(request, 'transcription/home.html', context)


# Upload Meeting Audio
def upload_audio(request):

    if request.method == 'POST':

        title = request.POST.get('title')
        audio_file = request.FILES.get('audio_file')
        if title and audio_file:
            audio_hash = _uploaded_audio_hash(audio_file)
            existing_meeting = _find_existing_audio(audio_hash)

            if existing_meeting:
                messages.info(
                    request,
                    f'This audio already exists as "{existing_meeting.title}".'
                )
                return redirect('view_transcription', existing_meeting.id)

            meeting = MeetingAudio.objects.create(
                title=title,
                audio_file=audio_file,
                status='Queued',
                transcription_error=''
            )

            task = transcribe_meeting.delay(meeting.id)

            messages.success(
                request,
                'Meeting uploaded and transcription queued successfully.'
            )

            return redirect('view_transcription', meeting.id)

        else:
            messages.error(request, 'Please provide both title and audio file.')

    return redirect('home')


def start_live_meeting(request):
    """Create a placeholder meeting row for a live microphone session."""
    if request.method != 'POST':
        return JsonResponse({
            'message': 'Only POST requests are supported.'
        }, status=405)

    title = request.POST.get('title', '').strip()

    if not title:
        return JsonResponse({
            'message': 'Please provide a meeting title.'
        }, status=400)

    active_meeting_id = request.session.get('active_live_meeting_id')
    if active_meeting_id:
        active_meeting = MeetingAudio.objects.filter(
            id=active_meeting_id,
            status='Recording'
        ).first()
        if active_meeting:
            return JsonResponse({
                'meeting_id': active_meeting.id,
                'status': active_meeting.status,
                'reused': True
            })
        request.session.pop('active_live_meeting_id', None)

    meeting = MeetingAudio.objects.create(
        title=title,
        status='Recording'
    )
    request.session['active_live_meeting_id'] = meeting.id
    request.session.modified = True

    return JsonResponse({
        'meeting_id': meeting.id,
        'status': meeting.status,
        'reused': False
    })


# View Meeting Details
def meeting_detail(request, id):

    meeting = get_object_or_404(MeetingAudio, id=id)

    context = {
        'meeting': meeting
    }

    return render(request, 'meeting_detail.html', context)


# Delete Meeting
def delete_meeting(request, id):

    meeting = get_object_or_404(MeetingAudio, id=id)

    # Delete associated audio file
    if meeting.audio_file:
        meeting.audio_file.delete(save=False)

    meeting.delete()

    messages.success(request, 'Meeting deleted successfully!')

    return redirect('home')


# Update Meeting Status
def update_status(request, id):

    meeting = get_object_or_404(MeetingAudio, id=id)

    if request.method == 'POST':

        status = request.POST.get('status')

        if status:
            meeting.status = status
            meeting.save()

            messages.success(request, 'Meeting status updated successfully!')

    return redirect('home')


# Display Transcription

def view_transcription(request, id):

    meeting = get_object_or_404(MeetingAudio, id=id)

    if request.method == "POST":

        if meeting.status in {"Queued", "Processing"}:
            return JsonResponse({
                "status": meeting.status,
                "message": "This meeting is already being processed."
            }, status=409)

        meeting.status = "Queued"
        meeting.processing_started_at = None
        meeting.transcription_error = ""
        meeting.diarization_status = "Not started"
        meeting.diarization_error = ""
        meeting.speaker_segments = []
        meeting.live_last_chunk_number = 0
        meeting.save(update_fields=[
            "status",
            "processing_started_at",
            "transcription_error",
            "diarization_status",
            "diarization_error",
            "speaker_segments",
            "live_last_chunk_number"
        ])

        task = transcribe_meeting.delay(meeting.id)

        return JsonResponse({
            "status": "Queued",
            "meeting_id": meeting.id,
            "task_id": task.id
        })

    context = {
        "meeting": meeting,
    }

    return render(
        request,
        "transcription/transcription.html",
        context
    )


def transcription_status(request, id):
    """Return the current background transcription state for the browser."""
    meeting = get_object_or_404(MeetingAudio, id=id)

    return JsonResponse({
        "status": meeting.status,
        "transcription": meeting.transcription or "",
        "transcript_segments": meeting.transcript_segments,
        "error": meeting.transcription_error,
        "diarization_status": meeting.diarization_status,
        "diarization_error": meeting.diarization_error,
        "speaker_segments": meeting.speaker_segments
    })


def download_transcript(request, id):
    """Download the diarized transcript when available, otherwise raw text."""
    meeting = get_object_or_404(MeetingAudio, id=id)

    if meeting.diarization_status == 'Completed' and meeting.speaker_segments:
        transcript = '\n'.join(
            f"[{segment['speaker']}] {segment['text']}"
            for segment in meeting.speaker_segments
        )
    else:
        transcript = meeting.transcription or ''

    response = HttpResponse(transcript, content_type='text/plain; charset=utf-8')
    response['Content-Disposition'] = (
        f'attachment; filename="meeting-{meeting.id}-transcript.txt"'
    )
    return response
