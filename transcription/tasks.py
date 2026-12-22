import os

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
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
            meeting.live_transcript_segments = []
            meeting.live_last_segment_end = 0.0
            meeting.save(update_fields=[
                "transcription",
                "transcript_segments",
                "detected_language",
                "language_probability",
                "live_transcript_segments",
                "live_last_segment_end",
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


@shared_task
def transcribe_live_snapshot(
    meeting_id,
    snapshot_path,
    chunk_number,
    selected_language="auto"
):
    """Transcribe a stable microphone snapshot and emit only new segments."""
    channel_layer = get_channel_layer()
    group_name = f"live_meeting_{meeting_id}"

    try:
        if not os.path.exists(snapshot_path):
            return {
                "meeting_id": meeting_id,
                "chunk_number": chunk_number,
                "status": "Missing snapshot"
            }

        if selected_language not in LANGUAGE_OPTIONS:
            selected_language = "auto"

        meeting = MeetingAudio.objects.get(id=meeting_id)
        if meeting.status not in {"Recording", "Queued"}:
            return {
                "meeting_id": meeting_id,
                "chunk_number": chunk_number,
                "status": "Skipped"
            }

        result = transcribe_audio_segments(
            snapshot_path,
            language=LANGUAGE_OPTIONS[selected_language]["code"]
        )

        previous_segments = meeting.live_transcript_segments or []
        previous_end = meeting.live_last_segment_end or 0.0
        new_segments = [
            segment for segment in result["segments"]
            if segment["end"] > previous_end + 0.1
        ]

        if new_segments:
            meeting.live_transcript_segments = (
                previous_segments + new_segments
            )
            meeting.live_last_segment_end = max(
                segment["end"] for segment in new_segments
            )
            meeting.save(update_fields=[
                "live_transcript_segments",
                "live_last_segment_end"
            ])

            async_to_sync(channel_layer.group_send)(
                group_name,
                {
                    "type": "live_partial_transcript",
                    "text": " ".join(
                        segment["text"] for segment in new_segments
                    ).strip(),
                    "segments": new_segments,
                    "chunk_number": chunk_number
                }
            )

        return {
            "meeting_id": meeting_id,
            "chunk_number": chunk_number,
            "segment_count": len(new_segments),
            "status": "Completed"
        }

    except Exception as error:
        async_to_sync(channel_layer.group_send)(
            group_name,
            {
                "type": "live_partial_error",
                "message": str(error),
                "chunk_number": chunk_number
            }
        )
        return {
            "meeting_id": meeting_id,
            "chunk_number": chunk_number,
            "status": "Failed",
            "error": str(error)
        }

    finally:
        if os.path.exists(snapshot_path):
            os.remove(snapshot_path)
