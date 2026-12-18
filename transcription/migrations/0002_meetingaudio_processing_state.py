from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="meetingaudio",
            name="processing_started_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="meetingaudio",
            name="transcription_error",
            field=models.TextField(blank=True, default=""),
        ),
    ]
