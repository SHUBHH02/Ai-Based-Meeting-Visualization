from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from transcription.models import MeetingAudio


class Command(BaseCommand):
    help = "Mark transcription jobs stuck in Processing as Failed."

    def add_arguments(self, parser):
        parser.add_argument(
            "--minutes",
            type=int,
            default=60,
            help="Processing age after which a job is considered stale.",
        )

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(minutes=options["minutes"])

        stale_meetings = MeetingAudio.objects.filter(
            status="Processing"
        ).filter(
            Q(processing_started_at__lt=cutoff)
            | Q(processing_started_at__isnull=True)
        )

        count = 0

        for meeting in stale_meetings:
            meeting.status = "Failed"
            meeting.processing_started_at = None
            meeting.transcription_error = (
                "Transcription was marked stale and requires retry."
            )
            meeting.save(update_fields=[
                "status",
                "processing_started_at",
                "transcription_error"
            ])
            count += 1

        self.stdout.write(
            self.style.SUCCESS(f"Recovered {count} stale transcription(s).")
        )
