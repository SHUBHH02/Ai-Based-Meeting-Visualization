from django.urls import path
from . import views

urlpatterns = [
    path('', views.home, name='home'),
    
    path('upload/', views.upload_audio, name='upload_audio'),

    path(
        'live-meeting/start/',
        views.start_live_meeting,
        name='start_live_meeting'
    ),

    path('meeting/<int:id>/', views.meeting_detail, name='meeting_detail'),

    path('delete/<int:id>/', views.delete_meeting, name='delete_meeting'),

    path('update-status/<int:id>/', views.update_status, name='update_status'),

    path('transcription/<int:id>/', views.view_transcription, name='view_transcription'),

    path(
        'transcription-status/<int:id>/',
        views.transcription_status,
        name='transcription_status'
    ),

    path(
        'transcription/<int:id>/download/',
        views.download_transcript,
        name='download_transcript'
    ),

]
