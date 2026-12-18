from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0002_meetingaudio_processing_state"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="detected_language",
            field=models.CharField(blank=True, default="", max_length=20),
        ),
        migrations.AddField(
            model_name="meetingaudio",
            name="language_probability",
            field=models.FloatField(blank=True, null=True),
        ),
    ]
