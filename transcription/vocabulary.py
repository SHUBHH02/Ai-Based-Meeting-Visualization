import difflib
import json
import re
from pathlib import Path

VOCAB_FILE = Path(__file__).resolve().parent / 'custom_vocabulary.json'
_cache = {'mtime': None, 'data': {'terms': [], 'replacements': {}}}


def _load():
    """Reload automatically when the JSON file is edited (no server restart)."""
    try:
        mtime = VOCAB_FILE.stat().st_mtime
    except OSError:
        return {'terms': [], 'replacements': {}}
    if mtime != _cache['mtime']:
        try:
            data = json.loads(VOCAB_FILE.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            data = {}
        _cache['data'] = {'terms': list(data.get('terms', [])),
                          'replacements': dict(data.get('replacements', {}))}
        _cache['mtime'] = mtime
    return _cache['data']


def get_hotwords():
    return ', '.join(_load()['terms'])


def get_initial_prompt():
    terms = _load()['terms']
    return f"Names and terms: {', '.join(terms)}." if terms else ''


# Only matches Latin-script words, so Hindi/Marathi text is never touched.
NAME_INTRO = re.compile(
    r"\b(my name is|i am|i'm|this is|myself|name is)\s+([A-Za-z]+)", re.IGNORECASE)


def apply_corrections(text):
    if not text:
        return text
    data = _load()

    # a) exact replacements, e.g. {"aria": "Arya"}
    for wrong, right in data['replacements'].items():
        text = re.sub(rf"\b{re.escape(wrong)}\b", right, text, flags=re.IGNORECASE)

    # b) "my name is aria" -> closest known name -> "Arya"
    names = {t.lower(): t for t in data['terms'] if t[:1].isupper()}
    if names:
        def fix(m):
            word = m.group(2).lower()
            if word in names:
                return f"{m.group(1)} {names[word]}"
            close = difflib.get_close_matches(word, list(names), n=1, cutoff=0.7)
            return f"{m.group(1)} {names[close[0]]}" if close else m.group(0)
        text = NAME_INTRO.sub(fix, text)
    return text