import json
import os
import re
import urllib.request

from .vocabulary import _load

API_URL = 'https://api.anthropic.com/v1/messages'
MODEL = os.getenv('MEETAI_LLM_MODEL', 'claude-haiku-5-5')
CHUNK_CHARS = 4000

SYSTEM = (
    "You fix speech-recognition errors in company meeting transcripts. "
    "Replace words that were clearly mis-heard with the word that makes sense "
    "from the sentence context (homophones, wrong names, wrong technical terms). "
    "Rules: keep the original language and script (English, Hindi, Marathi or a mix; "
    "never translate or transliterate). Do not add, remove, summarise or reorder "
    "content. Do not change grammar or style, only clearly mis-heard words. "
    "If unsure, leave the word unchanged. Fix capitalisation of names and punctuation "
    "only where a corrected word needs it. Output ONLY the corrected text, nothing else."
)


def enabled():
    return os.getenv('MEETAI_LLM_CORRECT') == '1' and bool(os.getenv('ANTHROPIC_API_KEY'))


def _chunks(text):
    sentences = re.split(r'(?<=[.!?।])\s+', text)
    current = ''
    for s in sentences:
        if current and len(current) + len(s) > CHUNK_CHARS:
            yield current
            current = ''
        current = f'{current} {s}'.strip()
    if current:
        yield current


def _call(chunk, terms):
    system = SYSTEM
    if terms:
        system += ' Known names and terms (use these spellings): ' + ', '.join(terms) + '.'
    body = json.dumps({
        'model': MODEL, 'max_tokens': 4096, 'system': system,
        'messages': [{'role': 'user', 'content': chunk}],
    }).encode('utf-8')
    req = urllib.request.Request(API_URL, data=body, headers={
        'content-type': 'application/json',
        'x-api-key': os.environ['ANTHROPIC_API_KEY'],
        'anthropic-version': '2023-06-01'})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read().decode('utf-8'))
    return ''.join(b.get('text', '') for b in data.get('content', []) if b.get('type') == 'text').strip()


def correct_transcript(text):
    if not text or not enabled():
        return text
    terms = _load()['terms']
    out = []
    for chunk in _chunks(text):
        try:
            fixed = _call(chunk, terms)
            # Safety: reject answers that look like rewriting or truncation.
            if fixed and 0.8 <= len(fixed) / len(chunk) <= 1.25:
                out.append(fixed)
                continue
        except Exception:
            pass
        out.append(chunk)
    return ' '.join(out)