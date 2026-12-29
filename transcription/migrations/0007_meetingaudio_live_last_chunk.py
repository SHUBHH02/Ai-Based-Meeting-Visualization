from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0006_meetingaudio_diarization"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="live_last_chunk_number",
            field=models.IntegerField(default=0),
        ),
    ]
