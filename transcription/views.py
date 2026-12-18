#user updation
from django.db import models
from .models import MeetingAudio


from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from django.http import JsonResponse
from .tasks import transcribe_meeting
from .transcription import LANGUAGE_OPTIONS


# Display Home Page and Meeting History
def home(request):

    meetings = MeetingAudio.objects.all().order_by('-uploaded_at')

    completed_count = MeetingAudio.objects.filter(
        status='Completed'
    ).count()

    context = {
        'meetings': meetings,
        'completed_count': completed_count
    }

    return render(request, 'transcription/home.html', context)


# Upload Meeting Audio
def upload_audio(request):

    if request.method == 'POST':

        title = request.POST.get('title')
        audio_file = request.FILES.get('audio_file')

        if title and audio_file:

            meeting = MeetingAudio.objects.create(
                title=title,
                audio_file=audio_file,
                status='Uploaded'
            )

            messages.success(request, 'Meeting audio uploaded successfully!')

            return redirect('home')

        else:
            messages.error(request, 'Please provide both title and audio file.')

    return redirect('home')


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

        selected_language = request.POST.get("language", "auto")

        if selected_language not in LANGUAGE_OPTIONS:
            selected_language = "auto"

        if meeting.status in {"Queued", "Processing"}:
            return JsonResponse({
                "status": meeting.status,
                "message": "This meeting is already being processed."
            }, status=409)

        meeting.status = "Queued"
        meeting.processing_started_at = None
        meeting.transcription_error = ""
        meeting.detected_language = ""
        meeting.language_probability = None
        meeting.save(update_fields=[
            "status",
            "processing_started_at",
            "transcription_error",
            "detected_language",
            "language_probability"
        ])

        task = transcribe_meeting.delay(meeting.id, selected_language)

        return JsonResponse({
            "status": "Queued",
            "meeting_id": meeting.id,
            "task_id": task.id
        })

    context = {
        "meeting": meeting,
        "language_options": LANGUAGE_OPTIONS.items()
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
        "detected_language": meeting.detected_language,
        "language_probability": meeting.language_probability,
        "error": meeting.transcription_error
    })
