
import os

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

from faster_whisper import WhisperModel


# Model will load only when transcription is requested
model = None


def get_whisper_model():

    global model

    if model is None:

        print("Loading Small Faster-Whisper model...")

        model = WhisperModel(
            "small",
            device="cpu",
            compute_type="int8"
        )

        print("Small model loaded successfully!")

    return model


def transcribe_audio_stream(audio_path):

    try:
        whisper_model = get_whisper_model()

        segments, info = whisper_model.transcribe(
            audio_path,
            beam_size=5,
            vad_filter=True,
            word_timestamps=True
        )

        for segment in segments:

            if segment.words:
                for word in segment.words:

                    yield {
                        "type": "word",
                        "text": word.word
                    }

            else:
                yield {
                    "type": "word",
                    "text": segment.text
                }

            yield {
                "type": "segment",
                "text": segment.text
            }

    except Exception as e:
        print("Whisper Transcription Error:", e)
        raise