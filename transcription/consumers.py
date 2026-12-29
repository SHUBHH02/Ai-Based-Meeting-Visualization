import asyncio
import json
import os
import shutil
from pathlib import Path
from uuid import uuid4

from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.conf import settings

from .models import MeetingAudio
from .tasks import transcribe_live_snapshot, transcribe_meeting


class MicrophoneConsumer(AsyncJsonWebsocketConsumer):
    """Accept microphone chunks and acknowledge transport-level events."""

    async def connect(self):
        self.chunk_count = 0
        self.total_bytes = 0
        self.group_name = (
            f"live_meeting_"
            f"{self.scope['url_route']['kwargs']['meeting_id']}"
        )
        self.session_path = None
        self.recording_started = False
        self.stop_processed = False
        await self.channel_layer.group_add(
            self.group_name,
            self.channel_name
        )
        await self.accept()
        await self.send_json({
            'type': 'connection',
            'status': 'connected',
            'message': 'Microphone WebSocket connected.'
        })

    async def receive(self, text_data=None, bytes_data=None):
        if bytes_data is not None:
            if not self.recording_started or not self.session_path:
                await self.send_json({
                    'type': 'error',
                    'message': 'Start the recording before sending audio.'
                })
                return

            await asyncio.to_thread(
                self._append_audio_chunk,
                self.session_path,
                bytes_data
            )
            self.chunk_count += 1
            self.total_bytes += len(bytes_data)

            snapshot_path = self._snapshot_path(self.chunk_count)
            await asyncio.to_thread(
                self._create_snapshot,
                self.session_path,
                snapshot_path
            )
            await asyncio.to_thread(
                transcribe_live_snapshot.delay,
                self.scope['url_route']['kwargs']['meeting_id'],
                snapshot_path,
                self.chunk_count
            )

            await self.send_json({
                'type': 'chunk_ack',
                'chunk_number': self.chunk_count,
                'bytes': len(bytes_data)
            })
            return

        if text_data:
            await self.receive_json(json.loads(text_data))

    async def receive_json(self, content, **kwargs):
        if content.get('type') == 'ping':
            await self.send_json({
                'type': 'pong'
            })
            return

        if content.get('type') == 'start':
            if self.recording_started or self.stop_processed:
                await self.send_json({
                    'type': 'error',
                    'message': 'This recording session has already started or stopped.'
                })
                return

            if not await self._can_start_recording():
                await self.send_json({
                    'type': 'error',
                    'message': 'This meeting already has a recording or is not available.'
                })
                await self.close(code=4409)
                return

            self.chunk_count = 0
            self.total_bytes = 0
            extension = '.ogg' if 'ogg' in content.get('mime_type', '') else '.webm'
            session_directory = Path(settings.MEDIA_ROOT) / 'live_sessions'
            self.session_path = str(
                session_directory / (
                    f"meeting_{self.scope['url_route']['kwargs']['meeting_id']}"
                    f"_{uuid4().hex}{extension}"
                )
            )
            await asyncio.to_thread(
                self._create_audio_file,
                self.session_path
            )
            self.recording_started = True
            await self.send_json({
                'type': 'recording_ready',
                'message': 'Audio storage ready.'
            })
            return

        if content.get('type') == 'stop':
            if not self.recording_started or self.stop_processed:
                await self.send_json({
                    'type': 'error',
                    'message': 'There is no active recording to stop.'
                })
                return

            meeting_id = self.scope['url_route']['kwargs']['meeting_id']
            attached = False
            if self.session_path and self.chunk_count:
                attached = await self._attach_audio_to_meeting()

            self.recording_started = False
            self.stop_processed = True

            if attached:
                await asyncio.to_thread(
                    transcribe_meeting.delay,
                    meeting_id
                )
            else:
                await self._mark_recording_aborted()
            await self.send_json({
                'type': 'recording_stopped',
                'chunk_count': self.chunk_count,
                'total_bytes': self.total_bytes,
                'stored': attached,
                'queued': attached
            })
            return

        await self.send_json({
            'type': 'error',
            'message': 'Unsupported microphone message.'
        })

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(
            self.group_name,
            self.channel_name
        )
        if self.recording_started and not self.stop_processed:
            await self._mark_recording_aborted()
            self.recording_started = False

    @staticmethod
    def _create_audio_file(file_path):
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        Path(file_path).touch()

    @staticmethod
    def _append_audio_chunk(file_path, chunk):
        with open(file_path, 'ab') as audio_file:
            audio_file.write(chunk)

    def _snapshot_path(self, chunk_number):
        snapshot_directory = Path(settings.MEDIA_ROOT) / 'live_snapshots'
        extension = Path(self.session_path).suffix
        return str(
            snapshot_directory / (
                f"meeting_{self.scope['url_route']['kwargs']['meeting_id']}"
                f"_{chunk_number}_{uuid4().hex}{extension}"
            )
        )

    @staticmethod
    def _create_snapshot(source_path, snapshot_path):
        os.makedirs(os.path.dirname(snapshot_path), exist_ok=True)
        shutil.copyfile(source_path, snapshot_path)

    async def live_partial_transcript(self, event):
        await self.send_json({
            'type': 'partial_transcript',
            'text': event['text'],
            'segments': event['segments'],
            'chunk_number': event['chunk_number']
        })

    async def live_partial_error(self, event):
        await self.send_json({
            'type': 'partial_transcript_error',
            'message': event['message'],
            'chunk_number': event['chunk_number']
        })

    @database_sync_to_async
    def _can_start_recording(self):
        meeting_id = self.scope['url_route']['kwargs']['meeting_id']
        return MeetingAudio.objects.filter(
            id=meeting_id,
            status='Recording',
            audio_file=''
        ).exists()

    @database_sync_to_async
    def _attach_audio_to_meeting(self):
        meeting_id = self.scope['url_route']['kwargs']['meeting_id']
        meeting = MeetingAudio.objects.get(id=meeting_id)

        if meeting.status != 'Recording' or meeting.audio_file.name:
            return False

        relative_path = os.path.relpath(
            self.session_path,
            settings.MEDIA_ROOT
        ).replace(os.sep, '/')
        meeting.audio_file.name = relative_path
        meeting.status = 'Queued'
        meeting.save(update_fields=['audio_file', 'status'])
        return True

    @database_sync_to_async
    def _mark_recording_aborted(self):
        meeting_id = self.scope['url_route']['kwargs']['meeting_id']
        meeting = MeetingAudio.objects.get(id=meeting_id)

        if meeting.status == 'Recording' and not meeting.audio_file.name:
            meeting.status = 'Failed'
            meeting.transcription_error = (
                'Live recording disconnected before it was stopped.'
            )
            meeting.save(update_fields=['status', 'transcription_error'])


class TranscriptionConsumer(AsyncJsonWebsocketConsumer):
    """Stream uploaded-file transcription events to the detail page."""

    async def connect(self):
        self.group_name = (
            f"meeting_transcription_"
            f"{self.scope['url_route']['kwargs']['meeting_id']}"
        )
        await self.channel_layer.group_add(
            self.group_name,
            self.channel_name
        )
        await self.accept()
        await self.send_json({
            'type': 'transcription_connection',
            'status': 'connected'
        })

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(
            self.group_name,
            self.channel_name
        )

    async def transcription_segment(self, event):
        await self.send_json({
            'type': 'transcription_segment',
            'segment': event['segment']
        })

    async def transcription_completed(self, event):
        await self.send_json({
            'type': 'transcription_completed'
        })

    async def transcription_error(self, event):
        await self.send_json({
            'type': 'transcription_error',
            'message': event['message']
        })

