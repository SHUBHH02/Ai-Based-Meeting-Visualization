# Meeting Intelligence Frontend

This directory contains the active Stitch-generated React/Vite frontend. The UI is connected to the Django backend through JSON APIs and Django Channels WebSockets.

## Stack

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- lucide-react

## Responsibilities

The frontend handles:

- Dashboard and meeting-card rendering.
- Upload and live-recording controls.
- Browser microphone permission and `MediaRecorder` capture.
- Five-second microphone chunk transport.
- Waveform rendering.
- File and live transcription previews from server WebSocket events.
- Translation selection and status display.
- Transcript expansion and TXT download controls.

The backend handles:

- Audio persistence.
- Transcription.
- Diarization.
- Translation.
- Celery task state.
- Database state and final authoritative results.

The browser does not run Whisper, Pyannote, IndicTrans2, or NLP processing.

## Install

From the repository root:

```powershell
cd frontend
npm install
```

## Run

Start Django on port 8000 first, then run:

```powershell
npm run dev
```

Open:

```text
http://127.0.0.1:3000
```

The Vite proxy forwards:

- `/meetings/*` to Django
- `/live-meeting/*` to Django
- `/ws/*` to Django Channels

## Build

```powershell
npm run build
```

The generated `dist/` directory is build output. It is not required for development and can be regenerated.

## Source structure

```text
src/
  App.tsx                    Application routing and server-state coordination
  api/meetingsApi.ts         Django API adapter and response normalization
  components/                Layout, upload, translation, status, and dialog components
  views/DashboardView.tsx    Meeting dashboard
  views/MeetingDetailView.tsx Transcript, translation, and regeneration view
  views/RecordLiveView.tsx   Microphone capture and WebSocket transport
  types.ts                   Shared frontend types
  utils/export.ts            Client-side export helpers
  index.css                  Generated UI styling
  main.tsx                   React entry point
```

## Important behavior

- File uploads start processing immediately.
- File transcription previews arrive through `/ws/meetings/<id>/transcription/`.
- Live microphone audio uses `/ws/meetings/<id>/microphone/`.
- The final full-file transcript replaces provisional preview content.
- Raw transcription remains visible until diarization completes.
- Speaker-labelled output is shown only after successful diarization.
- Translation is user-triggered and does not rerun transcription.
- Translation status is polled from Django every five seconds while the request is active.

## Design references

`design/` contains Stitch reference HTML and the original design prompt. It is not imported by the React application and is not required at runtime.

