from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0004_meetingaudio_transcript_segments"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="live_transcript_segments",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="meetingaudio",
            name="live_last_segment_end",
            field=models.FloatField(default=0.0),
        ),
    ]
