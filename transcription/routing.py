from django.urls import re_path

from .consumers import MicrophoneConsumer, TranscriptionConsumer


websocket_urlpatterns = [
    re_path(
        r'ws/meetings/(?P<meeting_id>\d+)/microphone/$',
        MicrophoneConsumer.as_asgi()
    ),
    re_path(
        r'ws/meetings/(?P<meeting_id>\d+)/transcription/$',
        TranscriptionConsumer.as_asgi()
    ),
]
