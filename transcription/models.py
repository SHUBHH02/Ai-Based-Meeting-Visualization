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

    live_last_chunk_number = models.IntegerField(
        default=0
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

    diarization_status = models.CharField(
        max_length=30,
        default='Not started'
    )

    diarization_error = models.TextField(
        blank=True,
        default=''
    )

    speaker_segments = models.JSONField(
        blank=True,
        default=list
    )

    def __str__(self):
        return self.title


class MeetingTranslation(models.Model):
    meeting = models.ForeignKey(
        MeetingAudio,
        on_delete=models.CASCADE,
        related_name='translations'
    )

    target_language = models.CharField(max_length=20)

    status = models.CharField(
        max_length=30,
        default='Queued'
    )

    translated_text = models.TextField(
        blank=True,
        default=''
    )

    translated_segments = models.JSONField(
        blank=True,
        default=list
    )

    error = models.TextField(
        blank=True,
        default=''
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['meeting', 'target_language'],
                name='unique_meeting_translation_language'
            )
        ]

    def __str__(self):
        return f'{self.meeting.title} - {self.target_language}'
