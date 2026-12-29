"""CPU diarization subprocess entry point for the isolated environment."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import torch
from pyannote.audio import Pipeline


def _load_wav_waveform(wav_path):
    """Load the generated mono 16-bit WAV without using TorchCodec."""
    with wave.open(wav_path, 'rb') as wav_file:
        if wav_file.getnchannels() != 1:
            raise RuntimeError('The diarization WAV must be mono.')
        if wav_file.getsampwidth() != 2:
            raise RuntimeError('The diarization WAV must use 16-bit samples.')

        sample_rate = wav_file.getframerate()
        audio_bytes = wav_file.readframes(wav_file.getnframes())

    waveform = torch.frombuffer(
        audio_bytes,
        dtype=torch.int16
    ).clone().to(torch.float32)
    waveform = (waveform / 32768.0).unsqueeze(0)
    return waveform, sample_rate


def main():
    audio_path, output_path = sys.argv[1:3]
    temporary_wav = None

    try:
        ffmpeg = shutil.which('ffmpeg')
        if not ffmpeg:
            raise RuntimeError('FFmpeg was not found on PATH.')

        with tempfile.NamedTemporaryFile(
            suffix='.wav',
            delete=False
        ) as wav_file:
            temporary_wav = wav_file.name

        conversion = subprocess.run(
            [
                ffmpeg,
                '-y',
                '-i', audio_path,
                '-vn',
                '-ac', '1',
                '-ar', '16000',
                '-sample_fmt', 's16',
                temporary_wav
            ],
            capture_output=True,
            text=True
        )
        if conversion.returncode != 0:
            raise RuntimeError(
                conversion.stderr.strip() or 'FFmpeg conversion failed.'
            )

        pipeline = Pipeline.from_pretrained(
            os.environ.get(
                'DIARIZATION_MODEL',
                'pyannote/speaker-diarization-community-1'
            ),
            token=os.environ.get('HF_TOKEN')
        )
        pipeline.to(torch.device('cpu'))
        waveform, sample_rate = _load_wav_waveform(temporary_wav)
        output = pipeline({
            'waveform': waveform,
            'sample_rate': sample_rate
        })
        annotation = getattr(output, 'speaker_diarization', output)
        intervals = []

        for turn, _, speaker in annotation.itertracks(yield_label=True):
            intervals.append({
                'speaker': str(speaker),
                'start': float(turn.start),
                'end': float(turn.end)
            })

        with open(output_path, 'w', encoding='utf-8') as result_file:
            json.dump(intervals, result_file)
    finally:
        if temporary_wav and os.path.exists(temporary_wav):
            os.remove(temporary_wav)


if __name__ == '__main__':
    main()
