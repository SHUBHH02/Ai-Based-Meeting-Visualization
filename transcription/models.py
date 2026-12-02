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

    status = models.CharField(
        max_length=50,
        default='Uploaded'
    )

    def __str__(self):
        return self.title