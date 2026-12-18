from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0003_meetingaudio_language_metadata"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="transcript_segments",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
