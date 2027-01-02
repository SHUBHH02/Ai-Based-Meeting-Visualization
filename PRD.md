# Meeting Intelligence — Product Requirements and Handoff

Last updated: 02 January 2027

## 1. Product summary

Meeting Intelligence is a free, local, open-source meeting analysis system. It accepts a meeting audio file or a live microphone recording, generates an English transcript, identifies speakers after transcription, and optionally translates the completed diarized transcript into a selected Indian language.

The priority order is:

1. Transcription accuracy.
2. Reliable server-side processing and persistence.
3. Correct speaker diarization.
4. Optional translation.
5. NLP extraction and dynamic charts.

The final full-file transcript is authoritative. Live and file-streaming previews are provisional and must be replaced by the final stored result.

## 2. Current implementation status

### Implemented

- React/Vite Stitch UI in `frontend/`.
- Django JSON API and Django Channels WebSocket backend.
- File upload with title and server-side media storage.
- Duplicate upload detection using an audio hash.
- Celery queueing through Redis.
- Faster-Whisper medium English transcription.
- Automatic CUDA/CPU device selection.
- Timestamped transcription segments in JSON fields.
- File-upload streaming preview through a transcription WebSocket.
- Live microphone capture with browser `MediaRecorder`.
- Five-second live audio chunks sent through WebSocket.
- Live audio accumulation and snapshot-based partial transcription.
- Final full-file transcription after live recording stops.
- One-recording-per-live-meeting protection.
- Separate transcription, diarization, and translation status tracking.
- Background Pyannote diarization through a separate `.diarization-venv`.
- Raw transcript remains visible while diarization is pending or processing.
- Speaker-labelled segments replace raw segments only after diarization completes.
- Indian-language translation is user-triggered from the detail page.
- Existing translations are reused per meeting and target language.
- Translation never calls transcription again.
- React polling for active meeting status and translation status.
- UTF-8 TXT export.
- IST date/time formatting through Django `Asia/Kolkata`.
- Legacy Django templates and their old routes have been removed; React is the active UI.

### Not implemented

- Automatic NLP extraction of dates, amounts, percentages, units, and trends.
- Dynamic chart generation from arbitrary meeting data.
- Transcript correction or normalization model.
- Authentication and multi-user access control.
- Production deployment configuration.
- Automated test suite.
- Persistent task-result audit/history.
- Search indexing.

## 3. User experience requirements

### Dashboard

The dashboard must provide:

- Meeting Intelligence navbar and dashboard entry.
- Summary statistics.
- File upload action.
- Live microphone action.
- Compact meeting cards.
- Meeting title, source, date, time, status, diarization status, and translation status.
- Pagination for larger meeting collections.
- Delete action with confirmation.
- No Generate button after upload; processing starts automatically.
- No Record Live item in the top navbar; live recording is launched from the dashboard action.

### File upload

The upload dialog must:

- Accept MP3, WAV, M4A, OGG, and WEBM files.
- Enforce the current 250 MB browser-side size limit.
- Allow an optional meeting title.
- Submit the file to Django.
- Close after successful submission.
- Create one server-side meeting record.
- Queue transcription automatically.

The active workflow transcribes uploaded and live audio strictly in English. Translation is a separate action after transcription and diarization.

### Meeting detail

The detail page must show:

- Meeting metadata and status badges.
- Raw English transcript while diarization is not completed.
- Diarized transcript only after diarization completes.
- A single transcript display area rather than separate permanent English and translation blobs.
- Translation button with a target-language selector.
- Translation status and selected language.
- Return/undo path to the English transcript.
- Regenerate transcript action.
- Show More/Show Less behavior for long transcript content.
- TXT download.
- Streaming preview while a file is being transcribed.

### Live microphone

The live screen must:

- Request browser microphone permission.
- Show a waveform animation.
- Create a server meeting before recording begins.
- Send audio through the existing WebSocket in approximately five-second chunks.
- Show server-generated partial English transcription.
- Stop and attach the final recording to the same meeting.
- Queue final full-file transcription automatically.
- Allow only one recording for a live meeting session.
- Mark abandoned/disconnected sessions as failed rather than leaving them indefinitely in Recording.

## 4. Architecture and stack

### Frontend

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- lucide-react

The React app is under `frontend/src/`. It communicates with Django using relative API paths through the Vite development proxy.

The browser performs only:

- UI rendering.
- Microphone permission and capture.
- MediaRecorder chunk production.
- Waveform visualization.
- WebSocket display of server events.

It does not perform transcription, diarization, translation, or database persistence.

### Backend

- Python 3.12
- Django 6.1.3
- SQLite
- Django Channels 4.3.2
- Daphne 4.2.3
- Celery 5.7.0
- Redis

Django exposes the React-facing JSON API under `/meetings/`. Channels exposes:

```text
/ws/meetings/<meeting_id>/microphone/
/ws/meetings/<meeting_id>/transcription/
```

### Speech transcription

- Faster-Whisper 1.2.1
- CTranslate2 4.9.1
- Whisper medium
- CUDA/FP16 when available
- CPU/int8 fallback
- `WHISPER_DEVICE=auto|cuda|cpu`

### Diarization

- Pyannote Community-1
- Separate `.diarization-venv`
- Separate subprocess launched by Celery
- Hugging Face model access may be required
- Current diarization runs after full transcription and does not run inside the live WebSocket

### Translation

- IndicTrans2 English-to-Indic 1B
- `transformers`
- `sentencepiece`
- `accelerate`
- `IndicTransToolkit`
- Optional Docker translation worker
- `requirements-translation.txt`
- `docker/translation.Dockerfile`
- `docker-compose.translation.yml`

The main project environment and diarization environment remain separate to avoid PyTorch/audio dependency conflicts.

## 5. Data model

`transcription/models.py` defines:

### MeetingAudio

Stores:

- Meeting title.
- Uploaded audio file.
- Upload timestamp.
- Flat English transcription.
- Timestamped Whisper segments.
- Live provisional segments.
- Live chunk ordering metadata.
- Processing status.
- Processing start time.
- Transcription error.
- Diarization status and error.
- Speaker-labelled segments.
- Detected language metadata retained from the transcription layer where applicable.

### MeetingTranslation

Stores one translation result per meeting and target language:

- Target language.
- Translation status.
- Translated flat text.
- Translated timestamped/speaker-labelled segments.
- Error text.
- Updated timestamp.

Translations are preserved. Requesting Hindi, then Marathi, then Hindi reuses the completed Hindi record rather than generating another Hindi result.

## 6. Processing flows

### File transcription

```text
POST /meetings/upload/
  -> MeetingAudio(status=Queued)
  -> transcribe_meeting Celery task
  -> status=Processing
  -> iter_transcription_segments()
  -> publish 15-second preview batches through Redis Channels
  -> save transcription and transcript_segments
  -> status=Completed
  -> queue diarize_meeting
```

The detail page subscribes to the transcription WebSocket while the task is queued or processing. The API refresh then supplies the authoritative saved transcript.

### Diarization

```text
Completed transcription
  -> diarize_meeting
  -> diarization_status=Processing
  -> separate diarization Python process
  -> speaker intervals
  -> align intervals with transcript timestamps
  -> save speaker_segments
  -> diarization_status=Completed
```

Before completion, the UI displays grouped raw transcription blocks without dummy speaker labels. After completion, actual speaker-labelled segments replace them.

### Live recording

```text
POST /live-meeting/start/
  -> MeetingAudio(status=Recording)
  -> microphone WebSocket
  -> append five-second binary chunks
  -> snapshot and partial task processing
  -> partial_transcript WebSocket events
  -> stop message
  -> attach final live_sessions file
  -> status=Queued
  -> transcribe_meeting
  -> diarize_meeting
```

The final full-file pass replaces all provisional live text.

### Translation

```text
POST /meetings/<id>/translate/
  -> validate Completed transcription and diarization
  -> find or create MeetingTranslation
  -> status=Queued
  -> translate_meeting Celery task
  -> optional Docker translation worker
  -> save translated_segments
  -> status=Completed
```

Translation receives existing English diarized segments. It does not rerun Whisper or diarization.

## 7. API contract

Current React-facing routes:

- `GET /meetings/`
- `GET /meetings/<id>/`
- `DELETE /meetings/<id>/`
- `POST /meetings/upload/`
- `POST /meetings/<id>/regenerate/`
- `POST /meetings/<id>/translate/`
- `GET /meetings/<id>/translate/status/`
- `GET /meetings/<id>/export/`
- `POST /live-meeting/start/`

The Vite development server proxies `/meetings`, `/live-meeting`, and `/ws` to Django on port 8000.

## 8. Run requirements

Required for the main application:

- Python 3.12
- Node.js and npm
- Docker Desktop
- Redis container
- Main Python virtual environment
- Celery worker
- Django/Daphne server
- React/Vite development server

Typical local startup:

```powershell
docker start meetai-redis

.venv\Scripts\Activate.ps1
celery -A MeetAI worker -l info --pool=solo

.venv\Scripts\Activate.ps1
python manage.py runserver 127.0.0.1:8000

cd frontend
npm run dev
```

Open `http://127.0.0.1:3000`.

Diarization additionally requires the isolated environment and model access configuration. Translation through Docker additionally requires a working NVIDIA container runtime when GPU execution is desired.

## 9. Known limitations

- Transcription quality varies with audio quality, accents, overlap, noise, and language content.
- English is the current authoritative transcription language.
- Partial previews are provisional and may differ from the final full-file pass.
- Diarization can assign one speaker to an entire recording when voices overlap or audio separation is weak.
- Diarization model access and PyTorch audio compatibility are environment-sensitive.
- Translation quality depends on IndicTrans2 model behavior and source transcript accuracy.
- NLP facts and dynamic charts are planned but not implemented.
- The project currently uses SQLite and local media storage.
- There is no authentication or production multi-user isolation.
- Automated tests are not currently included.
- Development runs multiple local processes; Docker Compose orchestration for the complete application is not yet implemented.

## 10. Roadmap

### Next priority — reliability

- Validate file streaming preview in multiple browsers and audio formats.
- Validate live WebSocket reconnect/disconnect behavior.
- Improve stale-task recovery and user-visible failure states.
- Add structured task progress events without interrupting transcript reading.
- Clean temporary live snapshots and translation files after success/failure.

### Accuracy

- Build a representative manual evaluation set.
- Compare beam sizes and VAD configurations.
- Measure word/segment accuracy for English and selected Indian-language audio.
- Evaluate noisy, overlapping, and mixed-language recordings.
- Consider correction/normalization only as a post-processing layer that preserves raw text.

### NLP and charts

- Extract numbers, currencies, percentages, units, years, dates, entities, and category/value relationships using deterministic NLP first.
- Store every extracted fact with transcript timestamp and source text.
- Generate chart specifications only when the transcript contains sufficient evidence.
- Support budgets, revenue, sales, timelines, comparisons, and other numerical trends without hardcoding a single meeting topic.
- Never invent values or relationships.

### Product readiness

- Add authentication and per-user meeting ownership.
- Replace SQLite/local media with deployment-ready storage when required.
- Add production Docker Compose orchestration.
- Add automated backend/API/task tests.
- Add monitoring and structured logs.
- Add configurable retention and cleanup policies.

## 11. Development rules

- Ask for approval before each new implementation step.
- Keep the implementation simple and avoid unnecessary abstractions.
- Do not sacrifice transcription accuracy for feature breadth.
- Preserve raw English transcription.
- Treat final full-file transcription as authoritative.
- Use actual diarization output only after diarization completes.
- Keep translation optional and user-triggered.
- Update the appropriate requirements file for every new dependency.
- Keep server-side processing and persistence on the backend.
- Do not commit or push Git changes unless explicitly requested.

