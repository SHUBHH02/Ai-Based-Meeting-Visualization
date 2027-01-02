# Meeting Intelligence

Meeting Intelligence is a local, open-source meeting analysis application. It accepts uploaded audio or live microphone recordings, produces an English transcript, runs speaker diarization in the background, and optionally translates the completed diarized transcript into an Indian language.

The application is split into a React frontend and a Django/Celery backend:

```text
React/Vite UI :3000
        │ HTTP API + WebSocket proxy
        ▼
Django/Daphne :8000 ── Redis :6379 ── Celery worker
        │                         │
        │                         ├─ Faster-Whisper transcription
        │                         ├─ separate Pyannote diarization process
        │                         └─ optional Docker IndicTrans2 translation
        ▼
SQLite database + media/
```

## Current features

- React dashboard, meeting cards, detail view, upload modal, and live-recording screen.
- File upload with server-side persistence and duplicate-audio detection.
- Automatic Celery queueing after upload.
- English transcription with Faster-Whisper medium.
- GPU/CPU-adaptive transcription: CUDA/FP16 when available, CPU/int8 fallback otherwise.
- Timestamped transcript segments stored in `MeetingAudio` JSON fields.
- File-transcription streaming preview through Django Channels WebSockets.
- Live microphone capture through browser `MediaRecorder` and five-second WebSocket chunks.
- Server-side live audio storage, partial preview transcription, and final authoritative full-file transcription.
- One recording per live meeting session.
- Background speaker diarization through a separate `.diarization-venv` process.
- Raw transcription remains visible while diarization is pending; speaker-labelled segments replace it only after diarization completes.
- Optional user-triggered Indian-language translation using IndicTrans2 1B.
- Translation results are cached per meeting and target language.
- IST timestamps through Django `Asia/Kolkata` timezone configuration.
- TXT export for English or completed translations.
- Dashboard refresh for queued and processing meetings.

## Stack

- Python 3.12
- Django 6.1.3
- Django Channels 4.3.2 and Daphne 4.2.3
- Celery 5.7.0
- Redis 8.2.1 client with Redis running in Docker
- SQLite
- Faster-Whisper 1.2.1 and CTranslate2 4.9.1
- React 19, TypeScript, Vite 8, Tailwind CSS 4, and lucide-react
- Pyannote Community-1 in a separate diarization environment
- IndicTrans2 1B in an optional Docker translation worker

## Repository layout

```text
MeetAI/
  settings.py       Django, timezone, Redis, worker, and model configuration
  urls.py           Root URL configuration
  asgi.py           HTTP/WebSocket entry point
  celery.py         Celery application
  wsgi.py           WSGI entry point

transcription/
  models.py         MeetingAudio and MeetingTranslation models
  views.py          React-facing JSON APIs and live-session creation
  urls.py           API routes
  tasks.py          Transcription, diarization, live-preview, and translation tasks
  transcription.py  Faster-Whisper model and segment iterator
  consumers.py      Microphone and file-transcription WebSocket consumers
  routing.py        WebSocket routes
  diarization_worker.py
  translation_worker.py
  migrations/
  management/commands/recover_stale_transcriptions.py

frontend/
  src/              React application
  package.json      Frontend scripts and dependencies
  vite.config.ts    Dev proxy for Django API and WebSockets

media/              Uploaded audio and temporary processing files
db.sqlite3          Local development database
docker/              Translation worker Dockerfile
docker-compose.translation.yml
requirements.txt    Main Python environment
requirements-translation.txt  Translation environment dependencies
PRD.md              Product requirements and implementation handoff
```

## Setup

From the repository root in PowerShell:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python manage.py migrate
```

If PowerShell blocks activation:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.venv\Scripts\Activate.ps1
```

Install React dependencies separately:

```powershell
cd frontend
npm install
cd ..
```

## Start the application

Redis is required before Celery, Channels, file streaming, or microphone streaming.

### Terminal 1 — Redis

Create the container once:

```powershell
docker run --name meetai-redis -p 6379:6379 -d --restart unless-stopped redis:latest
```

For later runs:

```powershell
docker start meetai-redis
docker exec meetai-redis redis-cli ping
```

Expected response:

```text
PONG
```

### Terminal 2 — Celery

```powershell
.venv\Scripts\Activate.ps1
celery -A MeetAI worker -l info --pool=solo
```

The solo pool is the practical local option on Windows.

### Terminal 3 — Django/Daphne

```powershell
.venv\Scripts\Activate.ps1
python manage.py runserver 127.0.0.1:8000
```

### Terminal 4 — React/Vite

```powershell
cd frontend
npm run dev
```

Open:

```text
http://127.0.0.1:3000
```

The active UI is React. Django on port 8000 serves the API, media, and WebSocket backend.

## Processing flows

### File upload

```text
React upload modal
  -> POST /meetings/upload/
  -> MeetingAudio(status=Queued)
  -> Redis/Celery transcribe_meeting
  -> Faster-Whisper English transcript
  -> timestamped transcript_segments saved
  -> MeetingAudio(status=Completed)
  -> diarize_meeting queued
  -> speaker_segments saved when diarization completes
```

The meeting detail page connects to:

```text
ws://127.0.0.1:8000/ws/meetings/<id>/transcription/
```

It displays provisional 15-second transcription blocks while the file task runs. The final database transcript is authoritative.

### Live microphone

```text
Dashboard live screen
  -> POST /live-meeting/start/
  -> MeetingAudio(status=Recording)
  -> WebSocket /ws/meetings/<id>/microphone/
  -> browser MediaRecorder sends five-second binary chunks
  -> server appends chunks to media/live_sessions/
  -> accumulated snapshots produce partial preview events
  -> stop attaches final audio to the same meeting
  -> transcribe_meeting queues final full-file transcription
  -> diarization runs after final transcription
```

The browser is responsible only for microphone capture, waveform rendering, and display. Audio persistence, transcription, diarization, translation, and database state changes are server-side.

### Translation

Translation starts only after English transcription and diarization are completed:

```text
Translate button
  -> target language selected
  -> POST /meetings/<id>/translate/
  -> Celery translate_meeting
  -> optional Docker IndicTrans2 worker
  -> MeetingTranslation row for that language
  -> React polls /meetings/<id>/translate/status/
```

Translation never calls transcription again. Existing translations are reused when available. The English transcript remains the source of truth.

## Important commands

Recover jobs stuck in processing:

```powershell
python manage.py recover_stale_transcriptions --minutes 60
```

This marks records stuck beyond the selected threshold as failed. Use it only when a worker has actually stopped or a job is known to be stale.

Inspect a meeting:

```powershell
python manage.py shell -c "from transcription.models import MeetingAudio; m=MeetingAudio.objects.get(id=MEETING_ID); print(m.status, m.diarization_status, m.transcription[:500])"
```

Replace `MEETING_ID` with a numeric ID.

## GPU and CPU behavior

The main transcription environment selects its device through `WHISPER_DEVICE`:

```text
auto  -> use CUDA when available, otherwise CPU
cuda  -> require CUDA
cpu   -> CPU/int8
```

The diarization environment remains separate because PyTorch/Pyannote dependencies can conflict with Faster-Whisper and ONNX Runtime. The translation worker can use an NVIDIA GPU through Docker when configured with the NVIDIA Container Toolkit.

## Development rules

- Keep transcription accuracy as the highest priority.
- Preserve the raw English transcript.
- Treat the final full-file result as authoritative over partial previews.
- Show speaker-labelled text only after diarization succeeds.
- Keep translation optional and user-triggered.
- Update the relevant requirements file when adding dependencies.
- Keep processing and persistence on the server; browser code should only handle capture and presentation.
- Do not commit or push Git changes unless explicitly requested.


