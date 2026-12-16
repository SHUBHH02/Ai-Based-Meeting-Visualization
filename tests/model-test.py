"""Mocked decoder test: python tests/model-test.py (no model download)."""
import io
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from transcription import transcription as engine

class ModelTests(unittest.TestCase):
    def test_overlap_ownership(self):
        words=[NS(start=.1,end=.3,word=' old'),NS(start=.5,end=.7,word=' new'),NS(start=3.8,end=4.0,word=' last'),NS(start=4.5,end=4.7,word=' next')]
        segment=NS(words=words,text=' old new last next')
        with patch.object(engine,'get_whisper_model',return_value=NS(transcribe=lambda *a,**k: (iter([segment]),None))):
            self.assertEqual(engine.transcribe_live_audio(io.BytesIO(), 'en',trim_start=.4,trim_end=.4,duration=4.8),'new last')
    def test_regular_window(self):
        segment=NS(text=' Hello there.')
        with patch.object(engine,'get_whisper_model',return_value=NS(transcribe=lambda *a,**k: (iter([segment]),None))):
            self.assertEqual(engine.transcribe_live_audio(io.BytesIO(),'en'),'Hello there.')
if __name__=='__main__':unittest.main()
