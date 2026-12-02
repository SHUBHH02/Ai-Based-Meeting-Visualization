
import os

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

from faster_whisper import WhisperModel

# Load Faster-Whisper model only once
model = WhisperModel(
    "small",
    device="cpu",
    compute_type="int8"
)


def transcribe_audio(audio_path):

    try:
        # Process uploaded audio
        segments, info = model.transcribe(
            audio_path,
            beam_size=5,
            vad_filter=True
        )

        # Collect transcription
        transcript = []

        for segment in segments:
            transcript.append(segment.text.strip())

        # Return final text
        return " ".join(transcript)

    except Exception as e:
        print("Whisper Transcription Error:", e)
        raise e