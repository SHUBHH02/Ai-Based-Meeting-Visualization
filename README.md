# MeetingInt — live earphone capture and audio uploads

This is a reconstructed Django project based on the uploaded manage.py, requirements.txt, .gitignore and SQLite database, and the matching public GitHub commit 94b880b. The dashboard and transcript page retain the original visual style and meeting history. Your latest supplied database is included byte-for-byte unchanged (32 meetings). The original standalone `frontend/` and media recordings were not uploaded and are not included here. No new database fields or migrations are required for this feature. If you already have a working original project, the safest option is to copy the new `transcription/` folder over the original after backing up, rather than replace the entire repository. This preserves your original media, frontend, database, settings and virtual environment. Do not delete the original folder.

## Run in VS Code (Windows PowerShell)

Open the extracted inner `Ai-Based-Meeting-Visualization` folder (the folder containing manage.py). Activate your existing Python environment if available, or create a fresh environment using a supported Python version (Python 3.11/3.12 with the minimal requirements is an option):

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-live.txt
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py runserver 8001 --noreload
```

If using your original environment, simply run `python manage.py check`, `python manage.py migrate`, and `python manage.py runserver 8001 --noreload`. The original requirements.txt is retained as supplied; requirements-live.txt is an optional minimal dependency list if exact pins are unavailable. Open http://127.0.0.1:8001/ in Chrome or Edge. First use may download the Faster-Whisper small model; CPU processing speed varies. You may set `$env:MEETAI_WHISPER_MODEL='base'` before starting the server for a faster but potentially less accurate model.

## Capture a meeting

1. Plug in wired earphones with a mic or pair Bluetooth earphones in Windows Settings. Confirm the microphone works in System > Sound > Input.
2. Enter a meeting title, click Connect Earphone, grant microphone permission and select the actual device in the dropdown.
3. Choose the language. For online meetings, optionally enable meeting tab/system audio capture. In Chrome/Edge's share dialog choose the meeting tab and enable audio sharing. Not every window or system audio source provides audio; if no shared audio track is provided the app stops with a message. The browser must show its permission/share indicators; pairing cannot be done silently by the website.
4. Click Start Listening. Speak and watch confirmed text append directly on the dashboard; no Generate Transcript button or separate page is needed for live audio. The waveform shows captured sound. Live text appears directly below the waveform. There is no View Transcription button in the live capture panel. Keep the dashboard open.
5. Click Stop & Save. The dashboard's live text clears immediately, as does an open live transcript tab (via a same-origin browser message, with polling as fallback). The last audio and all queued windows are processed before marking the meeting saved. Select View Transcription in Meeting History to read the stored text again. Live audio is not stored as an audio recording. Text is saved to SQLite incrementally. Faster-Whisper processing adds delay, and words at chunk boundaries may be imperfect. Bluetooth devices require a functioning input profile; output-only devices cannot capture nearby speech. Inform everyone before capturing a meeting. Keep the development server on localhost.

If the browser is closed without stopping, already saved text remains in SQLite, but unsent audio is lost and the meeting may remain marked Listening. Use Django admin to update that abandoned meeting's status if necessary. Original transcripts remain viewable even without old recordings; regeneration/playback requires the original media files.

## Upload an existing audio file

The dashboard now includes a separate **Upload Audio File** panel below live capture. Enter a meeting title, choose an audio file (MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, WEBM, WMA or AIFF; up to 100 MB), and click **Upload Meeting Audio**. The existing View Transcription page opens; click **Generate Transcript** to stream Faster-Whisper text and save the result. The recording is saved under media/meeting_audio/ and is playable from Meeting History. The uploaded-file workflow and live waveform are retained. Upload controls are disabled during live capture to avoid accidentally navigating away. No extra dependencies or database migrations were added.

If upgrading an existing installation, stop the server, back up your folder and copy only the new transcription/ folder and optionally README.md into your current project. Do not replace db.sqlite3 or media/ if you have saved new meetings or recordings since the previous ZIP.

## Checks

Python syntax and JavaScript syntax checked; database integrity and current count verified. Node worklet tests checked pause-based cuts, overlap, final flush and one hour of simulated sample coverage; mocked Python model tests checked overlap ownership and non-overlapping windows. This is not an hour-long real microphone or inference benchmark. Django and Faster-Whisper were not installed in the build environment, so server and physical headset tests could not be run here. Once dependencies are installed, run `python manage.py check` and `python manage.py test transcription`. The included Django tests (not run here) mock speech recognition and exercise create/chunk/status/finish, cleared live view versus saved view, boundary validation, existing transcripts, audio uploads and uploaded-file transcription. Physical microphone/Bluetooth and browser share audio tests must be performed on your Windows machine.

## Live recognition speed and accuracy

- Connect Earphone begins loading the local Faster-Whisper model. The first download can still take time. No browser cloud speech API is used.
- A speech pause can trigger a window after about 1.6 seconds; continuous speech uses up to 4.8 seconds of audio with 0.8 seconds of shared context at forced boundaries. The decoder uses timestamps to assign overlap words to a window. This is intended to reduce boundary mistakes, not guarantee zero duplicates or omissions.
- Confirmed text is appended without replacing earlier recognized words. This avoids visible hypothesis flicker, but cannot guarantee perfect recognition. Processing time depends on the CPU/GPU, speech and model. Text is not instant word-by-word. The queue accepts long meetings without a fixed meeting duration; if processing falls far behind (120 windows queued), capture stops and drains accepted audio. A failed request may leave some audio untranscribed; already saved text is preserved.
- Default: multilingual small model, CPU int8, live beam size 3, optional prior-text prompt off. Use English/Hindi/Marathi or auto based on the actual language. Try the following before starting Django (stop the old server first):

```powershell
$env:MEETAI_WHISPER_MODEL="small"
$env:MEETAI_LIVE_BEAM="3"
python manage.py runserver 8001 --noreload
```

Try `MEETAI_LIVE_BEAM=1` or `MEETAI_WHISPER_MODEL=base` for speed (possibly worse accuracy), or beam 5 / medium for accuracy (possibly slower). `MEETAI_WHISPER_THREADS` can tune CPU threads; leave unset initially. `MEETAI_WHISPER_DEVICE=cuda` is optional for a supported NVIDIA CUDA/CTranslate2 setup, with float16 by default; it is not configured automatically. `MEETAI_WHISPER_MODEL` also accepts a local CTranslate2-converted fine-tuned Whisper model path. `MEETAI_LIVE_CONTEXT=1` enables a recent-text prompt, which can also reinforce wrong words; leave off unless measured beneficial.

The starting source was the previous full MeetingInt_Live_Earphone_and_Upload.zip, combined with the newest six uploaded root files. Any other local edits, media files, or standalone frontend files not included in either source cannot be reproduced; retain them in your original project. No old files from the base ZIP were removed. No schema changes were made.

## Inline live display update

The live capture panel displays recognized text directly below the waveform while listening. The optional separate-page button has been removed from that panel only; history links and the uploaded-audio workflow remain unchanged. Stop & Save clears and hides the live text immediately and drains the remaining queued speech before finalizing the meeting. No recognition-engine settings or database data were changed in this update.

## Streaming captions update (default for microphone-only meetings)

Use current desktop Chrome or Edge (Chromium 135+ with the speech-recognition audio-track API). Keep **Instant live captions** checked, select English/Hindi/Marathi, connect the headset and click Start Listening. The actual selected microphone drives both the waveform and browser speech recognition. Partial results appear in gray below the waveform immediately as received; confirmed words appear in dark text and are appended to SQLite, without a Whisper audio batch. The browser may send audio to its speech service; internet and service availability can be required. Tell participants and uncheck this setting for local-only Whisper. Browser language support, accuracy, responsiveness and uninterrupted long sessions cannot be guaranteed. Partial words can be corrected; only final words are saved. Automatic restart handles normal recognition session endings; network and permission errors are reported. Stop & Save clears the inline text, asks recognition to finalize its remaining phrase (up to three seconds), saves confirmed text and refreshes Meeting History. Do not close the recording tab before saving. If recognition fails, previously saved text is retained; a non-final phrase may be lost.

The existing local Whisper mode remains available by unchecking Instant live captions. Shared meeting audio and automatic language detection use the existing local Whisper pipeline, not the browser captions mode. Uploaded recordings still use Whisper. A future fine-tuned Whisper model applies to these Whisper modes, not browser captions. No additional dependencies or migrations are required. No audio recordings are saved for live meetings. Start on port 8001 with `python manage.py runserver 8001 --noreload` and hard refresh the browser. Run `node tests/streaming-captions-test.cjs` for simulated recognizer tests; real microphone/browser/network performance must be checked locally. Django tests are in `transcription/tests.py`.
