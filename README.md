# AI-Based Meeting Visualization

An audio meeting transcription application built with Django, Faster-Whisper, Celery, Redis, and SQLite.

## Current capabilities

- Upload meeting audio with a title.
- Store meetings and uploaded files in SQLite and media/.
- Transcribe audio with Faster-Whisper medium.
- Use CUDA/float16 on compatible NVIDIA GPUs.
- Fall back to CPU/int8 automatically when CUDA is unavailable.
- Select automatic detection, English, Hindi, or Marathi.
- Store detected language and language confidence.
- Store a flat transcript and timestamped JSON segments.
- Queue transcription through Celery and Redis.
- Preserve previous transcript data when regeneration fails.
- Recover stale processing records.
- Poll background transcription status from the transcription page.

## Architecture

~~~text
Browser
   |
   | HTTP request
   v
Django view
   |
   | Celery task submission
   v
Redis broker
   |
   v
Celery worker
   |
   v
Faster-Whisper medium
   |
   v
SQLite MeetingAudio record
   |
   v
Browser status polling and final transcript
~~~

The current processing states are:

~~~text
Queued -> Processing -> Completed
                    --> Failed
~~~

## Technology stack

- Python
- Django 6.1.3
- Faster-Whisper 1.2.1
- CTranslate2 4.9.1
- Celery 5.7.0
- Redis Python client 8.2.1
- SQLite
- Vite/React prototype in frontend/

## Important files

~~~text
MeetAI/
  settings.py       Django and Celery configuration
  urls.py           Root URL configuration
  celery.py         Celery application setup
  asgi.py           ASGI entry point
  wsgi.py           WSGI entry point

transcription/
  models.py         MeetingAudio model
  views.py          Django views and status endpoint
  tasks.py          Background transcription task
  transcription.py  Faster-Whisper engine
  urls.py            Application routes
  migrations/       Database migrations
  management/       Recovery commands
  templates/        Django templates

media/              Uploaded audio files
db.sqlite3          Local database
frontend/            Separate Vite/React prototype
~~~

## Setup

From the repository root in PowerShell:

~~~powershell
python -m venv .venv
.venv/Scripts/Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python manage.py migrate
~~~

If PowerShell blocks activation:

~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.venv/Scripts/Activate.ps1
~~~

## GPU and CPU behavior

The application automatically prefers CUDA.

GPU mode:

~~~text
medium + CUDA + float16
~~~

CPU fallback:

~~~text
medium + CPU + int8
~~~

The optional CUDA runtime packages for CTranslate2 are:

~~~powershell
pip install nvidia-cublas-cu12==12.9.2.10 nvidia-cuda-runtime-cu12==12.9.79 nvidia-cuda-nvrtc-cu12==12.9.86
~~~

The first transcription may download the Faster-Whisper medium model from Hugging Face.


## Start Redis

Redis is used as the Celery broker and result backend. No Redis account is required.

Create the local Docker container once:

~~~powershell
docker run --name meetai-redis -p 6379:6379 -d --restart unless-stopped redis:latest
~~~

If it already exists:

~~~powershell
docker start meetai-redis
~~~


## Run the application

Use three terminals.

### Terminal 1: Redis

~~~powershell
docker start meetai-redis
~~~

### Terminal 2: Celery worker

~~~powershell
celery -A MeetAI worker -l info --pool=solo
~~~

The solo pool is suitable for local Windows development.

### Terminal 3: Django

~~~powershell
python manage.py runserver
~~~

Open:

~~~text
http://127.0.0.1:8000/
~~~

## Using transcription

1. Upload a meeting title and audio file.
2. Open the meeting transcription page.
3. Select Automatic detection, English, Hindi, or Marathi.
4. Click Generate Transcript or Regenerate Transcript.
5. The browser submits a Celery task.
6. The page shows Queued and then Processing.
7. The page polls status every five seconds.
8. The final transcript appears when the worker completes.

Automatic detection transcribes speech in its original language. It does not translate English into Hindi or Marathi.

## Manual task testing

List meetings and check whether their audio files exist:

~~~powershell
python manage.py shell -c "from transcription.models import MeetingAudio; import os; print([(m.id, m.title, m.audio_file.name, os.path.exists(m.audio_file.path)) for m in MeetingAudio.objects.all()])"
~~~

Choose an ID whose file-exists value is True:

~~~powershell
python manage.py shell -c "from transcription.tasks import transcribe_meeting; result = transcribe_meeting.delay(8, 'auto'); print(result.get(timeout=1800))"
~~~

Replace 8 with the selected meeting ID.

Inspect the result:

~~~powershell
python manage.py shell -c "from transcription.models import MeetingAudio; m = MeetingAudio.objects.get(id=8); print(m.status); print(m.detected_language); print(m.language_probability); print(len(m.transcript_segments)); print(m.transcription[:200])"
~~~

## Recovery

Recover jobs stuck in Processing:

~~~powershell
python manage.py recover_stale_transcriptions --minutes 60
~~~

This marks stale jobs as Failed and records a recovery message. Do not run it while a legitimate job has been processing longer than the selected timeout.

## Database model

MeetingAudio stores:

- Meeting title.
- Uploaded audio file.
- Upload timestamp.
- Flat transcript.
- Timestamped transcript segments in a JSON field.
- Processing status.
- Processing start time.
- Transcription error.
- Detected language.
- Language probability.

Timestamped segments are currently stored inside the meeting row rather than as separate database rows.

## Current limitations and future work

- Real-time microphone input.
- WebSocket audio transport.
- Final full-file correction after live recording.
- Duplicate chunk handling.
- Celery progress events beyond status polling.
- Numerical and trend extraction.
- Dynamic charts for budgets, sales, revenue, timelines, and other data.
- Dashboard date-only listing and detail page.



