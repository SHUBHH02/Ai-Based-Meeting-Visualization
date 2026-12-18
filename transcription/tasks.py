from celery import shared_task
from django.db import transaction
from django.utils import timezone

from .models import MeetingAudio
from .transcription import LANGUAGE_OPTIONS, transcribe_audio_segments


@shared_task
def transcribe_meeting(meeting_id, selected_language="auto"):
    """Transcribe one stored meeting in a Celery worker."""
    meeting = MeetingAudio.objects.get(id=meeting_id)

    if selected_language not in LANGUAGE_OPTIONS:
        selected_language = "auto"

    language_code = LANGUAGE_OPTIONS[selected_language]["code"]

    meeting.status = "Processing"
    meeting.processing_started_at = timezone.now()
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

    try:
        result = transcribe_audio_segments(
            meeting.audio_file.path,
            language=language_code
        )

        segments = result["segments"]
        transcript = " ".join(
            segment["text"] for segment in segments
        ).strip()

        with transaction.atomic():
            meeting.transcription = transcript
            meeting.transcript_segments = segments
            meeting.detected_language = result["language"]
            meeting.language_probability = result[
                "language_probability"
            ]
            meeting.status = "Completed"
            meeting.processing_started_at = None
            meeting.transcription_error = ""
            meeting.save(update_fields=[
                "transcription",
                "transcript_segments",
                "detected_language",
                "language_probability",
                "status",
                "processing_started_at",
                "transcription_error"
            ])

        return {
            "meeting_id": meeting.id,
            "status": meeting.status,
            "segment_count": len(segments)
        }

    except Exception as error:
        meeting.status = "Failed"
        meeting.processing_started_at = None
        meeting.transcription_error = str(error)
        meeting.save(update_fields=[
            "status",
            "processing_started_at",
            "transcription_error"
        ])
        raise
