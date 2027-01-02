from django.urls import path
from . import views

urlpatterns = [
    path('meetings/', views.api_list_meetings, name='api_meetings'),
    path('meetings/upload/', views.api_upload_meeting, name='api_upload_meeting'),
    path('meetings/<int:id>/', views.api_meeting_detail, name='api_meeting_detail'),
    path('meetings/<int:id>/regenerate/', views.api_regenerate_meeting, name='api_regenerate_meeting'),
    path('meetings/<int:id>/translate/', views.api_translate_meeting, name='api_translate_meeting'),
    path('meetings/<int:id>/translate/status/', views.api_translation_status, name='api_translation_status'),
    path('meetings/<int:id>/export/', views.api_export_meeting, name='api_export_meeting'),
    
    path(
        'live-meeting/start/',
        views.start_live_meeting,
        name='start_live_meeting'
    ),

]
