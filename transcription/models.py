from django.db import models

# Create your models here.

class MeetingAudio(models.Model):

    title = models.CharField(max_length=200)

    audio_file = models.FileField(
        upload_to='meeting_audio/'
    )

    uploaded_at = models.DateTimeField(auto_now_add=True)

    transcription = models.TextField(
        blank=True,
        null=True
    )

    transcript_segments = models.JSONField(
        blank=True,
        default=list
    )

    live_transcript_segments = models.JSONField(
        blank=True,
        default=list
    )

    live_last_segment_end = models.FloatField(
        default=0.0
    )

    status = models.CharField(
        max_length=50,
        default='Uploaded'
    )

    processing_started_at = models.DateTimeField(
        blank=True,
        null=True
    )

    transcription_error = models.TextField(
        blank=True,
        default=''
    )

    detected_language = models.CharField(
        max_length=20,
        blank=True,
        default=''
    )

    language_probability = models.FloatField(
        blank=True,
        null=True
    )

    def __str__(self):
        return self.title
