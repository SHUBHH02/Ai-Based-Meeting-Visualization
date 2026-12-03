import json

#user updation
from django.db import models
from .models import MeetingAudio


from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from django.http import StreamingHttpResponse
from .transcription import transcribe_audio_stream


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

        is_regeneration = bool(meeting.transcription)

        meeting.status = "Processing"
        meeting.save()

        audio_path = meeting.audio_file.path

        def generate():

            transcript_segments = []

            try:

                for event in transcribe_audio_stream(audio_path):

                    # Collect complete segments for database
                    if event["type"] == "segment":
                        transcript_segments.append(event["text"])

                    # Send event to browser
                    yield json.dumps(event, ensure_ascii=False) + "\n"

                # Save final transcript
                result = " ".join(transcript_segments).strip()

                meeting.transcription = result
                meeting.status = "Completed"
                meeting.save()

                message = (
                    "Transcription regenerated successfully!"
                    if is_regeneration
                    else "Transcription generated successfully!"
                )

                yield json.dumps({
                    "type": "done",
                    "message": message
                }, ensure_ascii=False) + "\n"

            except Exception as e:

                meeting.status = "Failed"
                meeting.save()

                yield json.dumps({
                    "type": "error",
                    "message": str(e)
                }, ensure_ascii=False) + "\n"

        response = StreamingHttpResponse(
            generate(),
            content_type="application/x-ndjson"
        )

        response["Cache-Control"] = "no-cache"
        response["X-Accel-Buffering"] = "no"

        return response

    context = {
        "meeting": meeting
    }

    return render(
        request,
        "transcription/transcription.html",
        context
    )
