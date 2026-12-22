import os
import site

if os.name == "nt":
    for site_packages in site.getsitepackages():
        for package in ("cublas", "cuda_runtime", "cuda_nvrtc"):
            dll_dir = os.path.join(
                site_packages,
                "nvidia",
                package,
                "bin"
            )

            if os.path.isdir(dll_dir):
                os.add_dll_directory(dll_dir)
                
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

from faster_whisper import WhisperModel


LANGUAGE_OPTIONS = {
    "auto": {
        "label": "Automatic detection",
        "code": None
    },
    "en": {
        "label": "English",
        "code": "en"
    },
    "hi": {
        "label": "Hindi",
        "code": "hi"
    },
    "mr": {
        "label": "Marathi",
        "code": "mr"
    }
}


# Model will load only when transcription is requested
model = None


def _load_whisper_model(device, compute_type):
    """Load the configured Whisper model for one hardware target."""
    return WhisperModel(
        "medium",
        device=device,
        compute_type=compute_type
    )


def get_whisper_model():

    global model

    if model is None:

        requested_device = os.environ.get(
            "WHISPER_DEVICE",
            "auto"
        ).lower()

        if requested_device not in {"auto", "cuda", "cpu"}:
            raise ValueError(
                "WHISPER_DEVICE must be 'auto', 'cuda', or 'cpu'."
            )

        if requested_device == "cpu":
            print("Loading Medium Faster-Whisper model on CPU...")
            model = _load_whisper_model("cpu", "int8")
            print("Medium model loaded successfully on CPU!")
            return model

        try:
            import ctranslate2

            cuda_available = ctranslate2.get_cuda_device_count() > 0
        except Exception:
            cuda_available = False

        if requested_device == "cuda" or cuda_available:
            try:
                print("Loading Medium Faster-Whisper model on GPU...")
                model = _load_whisper_model("cuda", "float16")
                print("Medium model loaded successfully on GPU!")
                return model
            except Exception as error:
                if requested_device == "cuda":
                    raise

                print(
                    "GPU model loading failed; falling back to CPU:"
                    f" {error}"
                )

        print("Loading Medium Faster-Whisper model on CPU...")
        model = _load_whisper_model("cpu", "int8")
        print("Medium model loaded successfully on CPU!")

    return model


def iter_transcription_segments(audio_path, language=None):
    """Yield normalized Whisper segments from one model invocation."""
    try:
        whisper_model = get_whisper_model()

        segments, info = whisper_model.transcribe(
            audio_path,
            language=language,
            beam_size=5,
            vad_filter=False,
            word_timestamps=True
        )

        yield {
            "type": "info",
            "language": info.language,
            "language_probability": info.language_probability
        }

        for segment in segments:
            yield {
                "type": "segment",
                "text": segment.text,
                "start": segment.start,
                "end": segment.end,
                "words": [
                    {
                        "text": word.word,
                        "start": word.start,
                        "end": word.end
                    }
                    for word in (segment.words or [])
                ]
            }

    except Exception as e:
        print("Whisper Transcription Error:", e)
        raise


def transcribe_audio_stream(audio_path, language=None):
    """Convert normalized segments into progressive browser events."""
    for event in iter_transcription_segments(audio_path, language):
        if event["type"] == "info":
            yield event
            continue

        words = event["words"]

        if words:
            for word in words:
                yield {
                    "type": "word",
                    "text": word["text"],
                    "start": word["start"],
                    "end": word["end"]
                }
        else:
            yield {
                "type": "word",
                "text": event["text"],
                "start": event["start"],
                "end": event["end"]
            }

        yield {
            "type": "segment",
            "text": event["text"],
            "start": event["start"],
            "end": event["end"]
        }


def transcribe_audio_segments(audio_path, language=None):
    """Return a complete timestamped transcript for final processing."""
    info = None
    transcript_segments = []

    for event in iter_transcription_segments(audio_path, language):
        if event["type"] == "info":
            info = event
            continue

        transcript_segments.append({
            "text": event["text"],
            "start": event["start"],
            "end": event["end"],
            "words": event["words"]
        })

    return {
        "language": info["language"],
        "language_probability": info["language_probability"],
        "segments": transcript_segments
    }
