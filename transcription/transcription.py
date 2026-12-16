import os
from threading import Lock
from .vocabulary import get_hotwords, get_initial_prompt
os.environ.setdefault('HF_HUB_DISABLE_SYMLINKS_WARNING','1')
model = None
model_lock = Lock()
def get_whisper_model():
    global model
    if model is None:
        from faster_whisper import WhisperModel
        device = os.getenv('MEETAI_WHISPER_DEVICE', 'cpu')
        compute_type = os.getenv('MEETAI_WHISPER_COMPUTE', 'int8' if device == 'cpu' else 'float16')
        model = WhisperModel(os.getenv('MEETAI_WHISPER_MODEL','small'), device=device,
                             compute_type=compute_type,
                             cpu_threads=int(os.getenv('MEETAI_WHISPER_THREADS', '0')))
    return model


def transcribe_audio_stream(audio_path):
    with model_lock:
        segments, _ = get_whisper_model().transcribe(
            audio_path, beam_size=5, vad_filter=True, word_timestamps=True,
            hotwords=get_hotwords() or None,
            initial_prompt=get_initial_prompt() or None)
        for segment in segments:
            if segment.words:
                for word in segment.words:
                    yield {'type':'word','text':word.word}
            else:
                yield {'type':'word','text':segment.text}
            yield {'type':'segment','text':segment.text}

def prepare_live_model():
    with model_lock:
        get_whisper_model()


def transcribe_live_audio(audio_file, language=None, *, trim_start=0.0,
                          trim_end=0.0, duration=None, previous_text=""):
    """Decode locally and commit only the portion assigned to this window.

    Context from overlapping audio helps at continuous-speech boundaries.
    Previous text is optional: a mistaken prompt can reinforce errors.
    """
    use_timestamps = bool(trim_start or trim_end)
    context = previous_text[-300:] if os.getenv('MEETAI_LIVE_CONTEXT') == '1' else ''
    prompt = ' '.join(filter(None, [get_initial_prompt(), context])) or None
    with model_lock:
        segments, _ = get_whisper_model().transcribe(
            audio_file, language=language, task='transcribe',
            beam_size=max(1, min(5, int(os.getenv('MEETAI_LIVE_BEAM', '3')))),
            vad_filter=True, vad_parameters={'min_silence_duration_ms': 350},
            condition_on_previous_text=False, initial_prompt=prompt or None,
            hotwords=get_hotwords() or None,
            word_timestamps=use_timestamps,
        )
        if not use_timestamps:
            return ' '.join(s.text.strip() for s in segments if s.text.strip()).strip()
        end = duration - trim_end
        pieces = []
        for segment in segments:
            if segment.words:
                for word in segment.words:
                    midpoint = (word.start + word.end) / 2
                    if trim_start <= midpoint and (not trim_end or midpoint < end):
                        pieces.append(word.word)
            elif trim_start <= (segment.start + segment.end) / 2 < end:
                pieces.append(segment.text)
        return ''.join(pieces).strip()

    