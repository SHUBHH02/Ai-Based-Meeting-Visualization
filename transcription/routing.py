from django.urls import re_path

from .consumers import MicrophoneConsumer


websocket_urlpatterns = [
    re_path(
        r'ws/meetings/(?P<meeting_id>\d+)/microphone/$',
        MicrophoneConsumer.as_asgi()
    ),
]
