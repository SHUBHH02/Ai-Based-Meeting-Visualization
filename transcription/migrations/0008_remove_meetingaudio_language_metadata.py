from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0007_meetingaudio_live_last_chunk"),
    ]

    operations = [
        migrations.RemoveField(
            model_name="meetingaudio",
            name="detected_language",
        ),
        migrations.RemoveField(
            model_name="meetingaudio",
            name="language_probability",
        ),
    ]
