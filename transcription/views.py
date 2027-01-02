import hashlib
import json
import os

#user updation
from .models import MeetingAudio, MeetingTranslation


from django.shortcuts import get_object_or_404
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.utils.timezone import localtime
from .tasks import transcribe_meeting, translate_meeting
from .translation import TRANSLATION_LANGUAGES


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


def _api_segment(segment):
    """Convert stored transcript metadata to the React UI segment shape."""
    start = float(segment.get('start', 0) or 0)
    minutes = int(start // 60)
    seconds = int(start % 60)
    return {
        'time': f'{minutes:02d}:{seconds:02d}',
        'speaker': segment.get('speaker', 'Transcript'),
        'text': segment.get('text', '')
    }


def _api_language_label(code):
    return TRANSLATION_LANGUAGES.get(code, code)


def _api_language_code(value):
    if value in TRANSLATION_LANGUAGES:
        return value
    for code, label in TRANSLATION_LANGUAGES.items():
        if label == value:
            return code
    return None


def _merge_transcript_segments(segments, window_seconds=15.0):
    """Group nearby raw transcription segments into readable preview blocks."""
    merged = []
    current = None
    for segment in segments or []:
        text = str(segment.get('text', '')).strip()
        if not text:
            continue
        start = float(segment.get('start', 0) or 0)
        end = float(segment.get('end', start) or start)
        if current is None:
            current = {
                'start': start,
                'end': end,
                'text': text,
            }
            continue
        if end - current['start'] <= window_seconds:
            current['end'] = end
            current['text'] = f"{current['text']} {text}".strip()
        else:
            merged.append(current)
            current = {
                'start': start,
                'end': end,
                'text': text,
            }
    if current:
        merged.append(current)
    return merged


def _api_meeting_payload(meeting):
    completed_translations = meeting.translations.filter(
        status='Completed'
    ).order_by('-updated_at')
    translations = {}
    for item in completed_translations:
        translations[_api_language_label(item.target_language)] = [
            _api_segment(segment)
            for segment in item.translated_segments
        ]

    latest_translation = completed_translations.first()
    latest_translation_state = meeting.translations.order_by('-updated_at').first()
    # Keep the normal transcription visible while diarization is queued or
    # processing. Speaker labels become authoritative only after diarization
    # has completed successfully.
    if meeting.diarization_status == 'Completed' and meeting.speaker_segments:
        display_segments = meeting.speaker_segments
    else:
        display_segments = _merge_transcript_segments(meeting.transcript_segments)

    uploaded_at = localtime(meeting.uploaded_at)
    return {
        'id': meeting.id,
        'title': meeting.title,
        'date': uploaded_at.strftime('%b %d, %Y'),
        'time': uploaded_at.strftime('%I:%M %p'),
        'source': 'Live' if meeting.status == 'Recording' or meeting.audio_file.name.startswith('live_sessions/') else 'File',
        'status': meeting.status,
        'diarization': (
            'Pending' if meeting.diarization_status == 'Not started'
            else meeting.diarization_status
        ),
        'translation': (
            _api_language_label(latest_translation_state.target_language)
            if latest_translation_state else None
        ),
        'translationStatus': (
            latest_translation_state.status
            if latest_translation_state else 'Not started'
        ),
        'fileName': os.path.basename(meeting.audio_file.name),
        'segments': [_api_segment(segment) for segment in display_segments],
        'translations': translations,
        'summary': '',
        'keyDecisions': [],
        'actionItems': [],
        'keyTopics': [],
        'extractedFacts': {
            'dates': 'None noted',
            'amounts': 'None noted',
            'percentages': 'None noted',
            'locations': 'None noted'
        },
        'charts': [],
        'errorMessage': meeting.transcription_error or meeting.diarization_error
    }


@ensure_csrf_cookie
def api_list_meetings(request):
    """REST adapter for the generated React dashboard."""
    if request.method != 'GET':
        return JsonResponse({'message': 'Only GET requests are supported.'}, status=405)
    meetings = MeetingAudio.objects.all().order_by('-uploaded_at')
    return JsonResponse([_api_meeting_payload(meeting) for meeting in meetings], safe=False)


def api_meeting_detail(request, id):
    """Return one meeting in the generated React data shape."""
    meeting = get_object_or_404(MeetingAudio, id=id)
    if request.method == 'DELETE':
        if meeting.audio_file:
            meeting.audio_file.delete(save=False)
        meeting.delete()
        return HttpResponse(status=204)
    if request.method != 'GET':
        return JsonResponse({'message': 'Only GET requests are supported.'}, status=405)
    return JsonResponse(_api_meeting_payload(meeting))


def api_upload_meeting(request):
    """Accept the React upload form and queue the existing transcription task."""
    if request.method != 'POST':
        return JsonResponse({'message': 'Only POST requests are supported.'}, status=405)

    audio_file = request.FILES.get('audio') or request.FILES.get('audio_file')
    title = request.POST.get('title', '').strip()
    if not audio_file:
        return JsonResponse({'message': 'Select an audio file.'}, status=400)

    audio_hash = _uploaded_audio_hash(audio_file)
    existing_meeting = _find_existing_audio(audio_hash)
    if existing_meeting:
        return JsonResponse(_api_meeting_payload(existing_meeting))

    meeting = MeetingAudio.objects.create(
        title=title or os.path.splitext(audio_file.name)[0],
        audio_file=audio_file,
        status='Queued',
        transcription_error=''
    )
    transcribe_meeting.delay(meeting.id)
    return JsonResponse(_api_meeting_payload(meeting), status=201)


def api_regenerate_meeting(request, id):
    """Queue regeneration while retaining the existing backend workflow."""
    if request.method != 'POST':
        return JsonResponse({'message': 'Only POST requests are supported.'}, status=405)
    meeting = get_object_or_404(MeetingAudio, id=id)
    if meeting.status in {'Queued', 'Processing'}:
        return JsonResponse({'message': 'This meeting is already processing.'}, status=409)

    meeting.status = 'Queued'
    meeting.processing_started_at = None
    meeting.transcription_error = ''
    meeting.diarization_status = 'Not started'
    meeting.diarization_error = ''
    meeting.speaker_segments = []
    meeting.live_last_chunk_number = 0
    meeting.save(update_fields=[
        'status', 'processing_started_at', 'transcription_error',
        'diarization_status', 'diarization_error', 'speaker_segments',
        'live_last_chunk_number'
    ])
    transcribe_meeting.delay(meeting.id)
    return JsonResponse(_api_meeting_payload(meeting))


def api_translate_meeting(request, id):
    """Queue or reuse a translation for the React meeting detail view."""
    if request.method != 'POST':
        return JsonResponse({'message': 'Only POST requests are supported.'}, status=405)
    meeting = get_object_or_404(MeetingAudio, id=id)
    try:
        payload = json.loads(request.body or '{}')
    except json.JSONDecodeError:
        payload = {}

    target_language = _api_language_code(payload.get('language', ''))
    if not target_language:
        return JsonResponse({'message': 'Choose a supported target language.'}, status=400)
    if meeting.status != 'Completed' or meeting.diarization_status != 'Completed':
        return JsonResponse({'message': 'Transcription and diarization must complete first.'}, status=409)

    existing = MeetingTranslation.objects.filter(
        meeting=meeting,
        target_language=target_language
    ).first()
    if existing and existing.status == 'Completed':
        return JsonResponse({
            'status': 'Completed',
            'language': _api_language_label(target_language),
            'segments': [_api_segment(segment) for segment in existing.translated_segments],
            'meeting': _api_meeting_payload(meeting)
        })
    if existing and existing.status in {'Queued', 'Processing'}:
        return JsonResponse({'message': 'This translation is already processing.'}, status=409)

    if existing is None:
        existing = MeetingTranslation(
            meeting=meeting,
            target_language=target_language
        )
    existing.status = 'Queued'
    existing.error = ''
    existing.translated_text = ''
    existing.translated_segments = []
    existing.save()
    translate_meeting.delay(meeting.id, target_language)
    return JsonResponse({
        'status': 'Queued',
        'language': _api_language_label(target_language),
        'segments': [],
        'meeting': _api_meeting_payload(meeting)
    }, status=202)


def api_translation_status(request, id):
    """Return translation progress for the React polling adapter."""
    meeting = get_object_or_404(MeetingAudio, id=id)
    label = request.GET.get('language', '')
    target_language = _api_language_code(label)
    if not target_language:
        return JsonResponse({'status': 'Not started', 'segments': []})
    translation = MeetingTranslation.objects.filter(
        meeting=meeting,
        target_language=target_language
    ).first()
    if not translation:
        return JsonResponse({'status': 'Not started', 'segments': []})
    return JsonResponse({
        'status': translation.status,
        'language': _api_language_label(target_language),
        'segments': [_api_segment(segment) for segment in translation.translated_segments],
        'error': translation.error
    })


def api_export_meeting(request, id):
    """Download the currently requested English or translated transcript."""
    meeting = get_object_or_404(MeetingAudio, id=id)
    language = request.GET.get('language', '')
    target_language = _api_language_code(language) if language else None
    if target_language:
        translation = MeetingTranslation.objects.filter(
            meeting=meeting,
            target_language=target_language,
            status='Completed'
        ).first()
        segments = translation.translated_segments if translation else []
        suffix = _api_language_label(target_language).lower()
    else:
        segments = (
            meeting.speaker_segments
            if meeting.diarization_status == 'Completed' and meeting.speaker_segments
            else _merge_transcript_segments(meeting.transcript_segments)
        )
        suffix = 'en'
    text = '\n'.join(
        f"[{segment.get('speaker', 'Unknown')}] {segment.get('text', '')}"
        for segment in segments
    )
    response = HttpResponse(text, content_type='text/plain; charset=utf-8')
    response['Content-Disposition'] = (
        f'attachment; filename="meeting-{meeting.id}-{suffix}.txt"'
    )
    return response


