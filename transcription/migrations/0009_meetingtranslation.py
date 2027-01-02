from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("transcription", "0008_remove_meetingaudio_language_metadata"),
    ]

    operations = [
        migrations.CreateModel(
            name="MeetingTranslation",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID"
                    ),
                ),
                ("target_language", models.CharField(max_length=20)),
                (
                    "status",
                    models.CharField(default="Queued", max_length=30)
                ),
                (
                    "translated_text",
                    models.TextField(blank=True, default="")
                ),
                (
                    "translated_segments",
                    models.JSONField(blank=True, default=list)
                ),
                ("error", models.TextField(blank=True, default="")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "meeting",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="translations",
                        to="transcription.meetingaudio"
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("meeting", "target_language"),
                        name="unique_meeting_translation_language"
                    )
                ],
            },
        ),
    ]
