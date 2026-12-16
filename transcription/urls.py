from django.urls import path
from . import views
urlpatterns = [
    path('', views.home, name='home'),
    path('upload/', views.upload_audio, name='upload_audio'),
    path('meeting/<int:id>/', views.meeting_detail, name='meeting_detail'),
    path('delete/<int:id>/', views.delete_meeting, name='delete_meeting'),
    path('update-status/<int:id>/', views.update_status, name='update_status'),
    path('transcription/<int:id>/', views.view_transcription, name='view_transcription'),
    path('live/prepare/', views.live_prepare, name='live_prepare'),
    path('live/start/', views.live_start, name='live_start'),
    path('live/<int:id>/chunk/', views.live_chunk, name='live_chunk'),
    path('live/<int:id>/caption/', views.live_caption, name='live_caption'),
    path('live/<int:id>/finish/', views.live_finish, name='live_finish'),
    path('live/<int:id>/status/', views.live_status, name='live_status'),
]
