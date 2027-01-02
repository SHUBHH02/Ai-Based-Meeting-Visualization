import os
import json
import re
import subprocess
import tempfile
from pathlib import Path

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from celery import shared_task
from django.db import transaction
from django.utils import timezone

from .models import MeetingAudio, MeetingTranslation
from .transcription import (
    iter_transcription_segments,
    transcribe_audio_segments
)


def _publish_transcription_event(meeting_id, event_type, **payload):
    """Publish a file-transcription event without failing the task on Redis issues."""
    try:
        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f'meeting_transcription_{meeting_id}',
            {
                'type': event_type,
                **payload
            }
        )
    except Exception as error:
        print(f'Could not publish transcription event: {error}')


TRANSCRIPTION_STREAM_BATCH_SECONDS = 15.0
MIN_TRANSLATION_BLOCK_SECONDS = 30.0
MAX_TRANSLATION_BLOCK_SECONDS = 45.0


def _publish_transcription_batch(meeting_id, segments):
    """Publish a compact browser update while retaining full DB segments."""
    if not segments:
        return

    _publish_transcription_event(
        meeting_id,
        'transcription_segment',
        segment={
            'text': ' '.join(segment['text'] for segment in segments).strip(),
            'start': segments[0]['start'],
            'end': segments[-1]['end'],
            'words': [
                word
                for segment in segments
                for word in segment.get('words', [])
            ]
        }
    )


@shared_task
def transcribe_meeting(meeting_id):
    """Transcribe one stored meeting in a Celery worker."""
    meeting = MeetingAudio.objects.get(id=meeting_id)

    meeting.status = "Processing"
    meeting.processing_started_at = timezone.now()
    meeting.transcription_error = ""
    meeting.save(update_fields=[
        "status",
        "processing_started_at",
        "transcription_error"
    ])

    try:
        segments = []
        stream_batch = []
        for event in iter_transcription_segments(meeting.audio_file.path):
            segment = {
                'text': event['text'],
                'start': event['start'],
                'end': event['end'],
                'words': event['words']
            }
            segments.append(segment)
            stream_batch.append(segment)
            if (
                stream_batch[-1]['end'] - stream_batch[0]['start']
                >= TRANSCRIPTION_STREAM_BATCH_SECONDS
            ):
                _publish_transcription_batch(meeting.id, stream_batch)
                stream_batch = []

        _publish_transcription_batch(meeting.id, stream_batch)

        transcript = " ".join(
            segment["text"] for segment in segments
        ).strip()

        with transaction.atomic():
            meeting.transcription = transcript
            meeting.transcript_segments = segments
            meeting.status = "Completed"
            meeting.processing_started_at = None
            meeting.transcription_error = ""
            meeting.live_transcript_segments = []
            meeting.live_last_segment_end = 0.0
            meeting.live_last_chunk_number = 0
            meeting.diarization_status = 'Queued'
            meeting.diarization_error = ''
            meeting.speaker_segments = []
            meeting.save(update_fields=[
                "transcription",
                "transcript_segments",
                "live_transcript_segments",
                "live_last_segment_end",
                "live_last_chunk_number",
                "diarization_status",
                "diarization_error",
                "speaker_segments",
                "status",
                "processing_started_at",
                "transcription_error"
            ])

        try:
            diarize_meeting.delay(meeting.id)
        except Exception as error:
            meeting.diarization_status = 'Failed'
            meeting.diarization_error = (
                f'Could not queue diarization: {error}'
            )
            meeting.save(update_fields=[
                'diarization_status',
                'diarization_error'
            ])

        _publish_transcription_event(meeting.id, 'transcription_completed')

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
def diarize_meeting(meeting_id):
    """Run CPU diarization after transcription without blocking the transcript."""
    from django.conf import settings

    meeting = MeetingAudio.objects.get(id=meeting_id)
    meeting.diarization_status = 'Processing'
    meeting.diarization_error = ''
    meeting.save(update_fields=['diarization_status', 'diarization_error'])

    output_path = None
    try:
        if not meeting.audio_file:
            raise ValueError('Meeting has no audio file for diarization.')

        with tempfile.NamedTemporaryFile(
            suffix='.json',
            delete=False
        ) as output_file:
            output_path = output_file.name

        environment = os.environ.copy()
        environment['DIARIZATION_MODEL'] = settings.DIARIZATION_MODEL
        command = [
            settings.DIARIZATION_PYTHON,
            '-m',
            'transcription.diarization_worker',
            meeting.audio_file.path,
            output_path
        ]
        result = subprocess.run(
            command,
            cwd=settings.BASE_DIR,
            env=environment,
            capture_output=True,
            text=True,
            timeout=60 * 60 * 4
        )
        if result.returncode != 0:
            raise RuntimeError(
                result.stderr.strip() or 'Diarization subprocess failed.'
            )

        with open(output_path, 'r', encoding='utf-8') as result_file:
            speaker_intervals = json.load(result_file)

        speaker_segments = _align_speakers(
            meeting.transcript_segments,
            speaker_intervals
        )
        meeting.speaker_segments = speaker_segments
        meeting.diarization_status = 'Completed'
        meeting.diarization_error = ''
        meeting.save(update_fields=[
            'speaker_segments',
            'diarization_status',
            'diarization_error'
        ])
        return {
            'meeting_id': meeting.id,
            'status': meeting.diarization_status,
            'segment_count': len(speaker_segments)
        }
    except Exception as error:
        meeting.diarization_status = 'Failed'
        meeting.diarization_error = str(error)
        meeting.save(update_fields=['diarization_status', 'diarization_error'])
        return {
            'meeting_id': meeting.id,
            'status': meeting.diarization_status,
            'error': str(error)
        }
    finally:
        if output_path and os.path.exists(output_path):
            os.remove(output_path)


def _merge_translation_segments(segments):
    """Build larger same-speaker translation blocks at sentence boundaries."""
    merged = []
    terminal_punctuation = re.compile(r'[.!?。！？؟]\s*$')
    current = None

    for segment in segments:
        if current is None or current['speaker'] != segment['speaker']:
            if current is not None:
                merged.append(current)
            current = {
                'speaker': segment['speaker'],
                'text': segment['text'],
                'start': segment.get('start', 0),
                'end': segment.get('end', 0)
            }
            continue

        current['text'] = f"{current['text']} {segment['text']}".strip()
        current['end'] = segment.get('end', current['end'])
        block_duration = current['end'] - current['start']
        ends_sentence = bool(terminal_punctuation.search(current['text']))
        if (
            block_duration >= MIN_TRANSLATION_BLOCK_SECONDS
            and ends_sentence
        ) or block_duration >= MAX_TRANSLATION_BLOCK_SECONDS:
            merged.append(current)
            current = None

    if current is not None:
        merged.append(current)

    for segment in merged:
        if not terminal_punctuation.search(segment['text']):
            segment['text'] = f"{segment['text']} ."

    return merged


@shared_task
def translate_meeting(meeting_id, target_language):
    """Translate completed diarized English segments with IndicTrans2 1B."""
    from django.conf import settings

    meeting = MeetingAudio.objects.get(id=meeting_id)
    translation, _ = MeetingTranslation.objects.get_or_create(
        meeting=meeting,
        target_language=target_language
    )
    translation.status = 'Processing'
    translation.error = ''
    translation.translated_text = ''
    translation.translated_segments = []
    translation.save(update_fields=[
        'status',
        'error',
        'translated_text',
        'translated_segments',
        'updated_at'
    ])

    input_path = None
    output_path = None
    try:
        if meeting.status != 'Completed':
            raise ValueError('Meeting transcription is not completed.')
        if meeting.diarization_status != 'Completed':
            raise ValueError('Meeting diarization is not completed.')
        if not meeting.speaker_segments:
            raise ValueError('Meeting has no diarized segments to translate.')

        temporary_directory = Path(settings.BASE_DIR) / 'media' / 'translation_tmp'
        temporary_directory.mkdir(parents=True, exist_ok=True)

        translation_segments = _merge_translation_segments(
            meeting.speaker_segments
        )

        with tempfile.NamedTemporaryFile(
            mode='w',
            suffix='.json',
            encoding='utf-8',
            delete=False,
            dir=temporary_directory
        ) as input_file:
            input_path = input_file.name
            json.dump({
                'target_language': target_language,
                'segments': translation_segments
            }, input_file, ensure_ascii=False)

        with tempfile.NamedTemporaryFile(
            suffix='.json',
            delete=False,
            dir=temporary_directory
        ) as output_file:
            output_path = output_file.name

        environment = os.environ.copy()
        environment['TRANSLATION_MODEL'] = settings.TRANSLATION_MODEL

        if settings.TRANSLATION_DOCKER:
            base_directory = Path(settings.BASE_DIR).resolve()
            input_relative_path = Path(input_path).resolve().relative_to(
                base_directory
            ).as_posix()
            output_relative_path = Path(output_path).resolve().relative_to(
                base_directory
            ).as_posix()
            command = [
                'docker',
                'compose',
                '-f',
                settings.TRANSLATION_DOCKER_COMPOSE_FILE,
                'run',
                '--rm',
                '-T',
                settings.TRANSLATION_DOCKER_SERVICE,
                'python3',
                '-m',
                'transcription.translation_worker',
                f'/app/{input_relative_path}',
                f'/app/{output_relative_path}'
            ]
        else:
            command = [
                settings.TRANSLATION_PYTHON,
                '-m',
                'transcription.translation_worker',
                input_path,
                output_path
            ]
        result = subprocess.run(
            command,
            cwd=settings.BASE_DIR,
            env=environment,
            capture_output=True,
            text=True,
            timeout=60 * 60 * 4
        )
        if result.returncode != 0:
            raise RuntimeError(
                result.stderr.strip() or 'Translation subprocess failed.'
            )

        with open(output_path, 'r', encoding='utf-8') as output_file:
            translated_segments = json.load(output_file)

        translation.translated_segments = translated_segments
        translation.translated_text = '\n'.join(
            f"[{segment['speaker']}] {segment['text']}"
            for segment in translated_segments
        )
        translation.status = 'Completed'
        translation.error = ''
        translation.save(update_fields=[
            'translated_segments',
            'translated_text',
            'status',
            'error',
            'updated_at'
        ])
        return {
            'meeting_id': meeting.id,
            'target_language': target_language,
            'status': translation.status,
            'segment_count': len(translated_segments)
        }
    except Exception as error:
        translation.status = 'Failed'
        translation.error = str(error)
        translation.save(update_fields=['status', 'error', 'updated_at'])
        return {
            'meeting_id': meeting.id,
            'target_language': target_language,
            'status': translation.status,
            'error': translation.error
        }
    finally:
        for temporary_path in (input_path, output_path):
            if temporary_path and os.path.exists(temporary_path):
                os.remove(temporary_path)


MAX_SPEAKER_SEGMENT_SECONDS = 15.0


def _merge_speaker_segments(segments):
    """Combine nearby consecutive Whisper segments from one speaker."""
    merged = []
    for segment in segments:
        if not merged:
            merged.append(segment)
            continue

        previous = merged[-1]
        merged_duration = segment['end'] - previous['start']
        if (
            segment['speaker'] == previous['speaker']
            and merged_duration <= MAX_SPEAKER_SEGMENT_SECONDS
        ):
            previous['text'] = (
                f"{previous['text'].rstrip()} {segment['text'].lstrip()}"
            ).strip()
            previous['end'] = segment['end']
            previous['words'].extend(segment.get('words', []))
        else:
            merged.append(segment)

    return merged


def _align_speakers(transcript_segments, speaker_intervals):
    """Attach speakers and merge nearby segments into readable turns."""
    aligned = []
    for segment in transcript_segments:
        best_speaker = 'Unknown'
        best_overlap = 0.0
        for interval in speaker_intervals:
            overlap = max(
                0.0,
                min(segment['end'], interval['end'])
                - max(segment['start'], interval['start'])
            )
            if overlap > best_overlap:
                best_overlap = overlap
                best_speaker = interval['speaker']

        aligned.append({
            'speaker': best_speaker,
            'text': segment['text'],
            'start': segment['start'],
            'end': segment['end'],
            'words': segment.get('words', [])
        })
    return _merge_speaker_segments(aligned)


@shared_task
def transcribe_live_snapshot(
    meeting_id,
    snapshot_path,
    chunk_number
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

        meeting = MeetingAudio.objects.get(id=meeting_id)
        if meeting.status not in {"Recording", "Queued"}:
            return {
                "meeting_id": meeting_id,
                "chunk_number": chunk_number,
                "status": "Skipped"
            }

        result = transcribe_audio_segments(snapshot_path)

        previous_segments = meeting.live_transcript_segments or []
        previous_end = meeting.live_last_segment_end or 0.0
        previous_chunk = meeting.live_last_chunk_number or 0
        if chunk_number <= previous_chunk:
            return {
                "meeting_id": meeting_id,
                "chunk_number": chunk_number,
                "status": "Skipped stale snapshot"
            }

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
            meeting.live_last_chunk_number = chunk_number
            meeting.save(update_fields=[
                "live_transcript_segments",
                "live_last_segment_end",
                "live_last_chunk_number"
            ])

        elif chunk_number > previous_chunk:
            meeting.live_last_chunk_number = chunk_number
            meeting.save(update_fields=['live_last_chunk_number'])

        if new_segments:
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
