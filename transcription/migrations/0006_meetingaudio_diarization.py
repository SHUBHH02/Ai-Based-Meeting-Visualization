from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0005_meetingaudio_live_transcript"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="diarization_status",
            field=models.CharField(default="Not started", max_length=30),
        ),
        migrations.AddField(
            model_name="meetingaudio",
            name="diarization_error",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="meetingaudio",
            name="speaker_segments",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
