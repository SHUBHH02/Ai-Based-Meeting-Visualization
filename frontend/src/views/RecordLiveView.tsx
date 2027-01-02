import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Square,
  Timer,
  X,
} from 'lucide-react';
import { Meeting, TranscriptSegment } from '../types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatSeconds } from '../utils/export';

interface RecordLiveViewProps {
  onBack: () => void;
  onStartRecording: (title: string) => Promise<Meeting>;
  onOpenMeeting: (meetingId: string) => void;
}

type CaptureState = 'ready' | 'recording' | 'submitting' | 'submitted' | 'discarded';

const BASE_WAVE_HEIGHTS = [
  28, 44, 64, 38, 72, 52, 80, 42, 60, 76, 48, 66, 36, 58, 70, 40, 62, 74, 46, 54, 32, 48, 60, 34,
];

export function RecordLiveView({
  onBack,
  onStartRecording,
  onOpenMeeting,
}: RecordLiveViewProps) {
  const [captureState, setCaptureState] = useState<CaptureState>('ready');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [createdMeeting, setCreatedMeeting] = useState<Meeting | null>(null);
  const [previewSegments, setPreviewSegments] = useState<TranscriptSegment[]>([]);
  const [interimText, setInterimText] = useState('');
  const [waveLevels, setWaveLevels] = useState<number[]>(BASE_WAVE_HEIGHTS.map(() => 20));

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const elapsedRef = useRef(0);

  const stopHardwareStreams = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore recorder stop errors during teardown.
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    try {
      sessionStorage.removeItem('mi_active_recording');
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  useEffect(() => {
    return () => {
      stopHardwareStreams();
    };
  }, [stopHardwareStreams]);

  const startCapture = async () => {
    setMicError(null);
    setSubmitError(null);
    setPreviewSegments([]);
    setInterimText('');
    setElapsedSeconds(0);
    elapsedRef.current = 0;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Your browser does not support live microphone recording.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const meeting = await onStartRecording(meetingTitle);
      setCreatedMeeting(meeting);
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${protocol}://${window.location.host}/ws/meetings/${meeting.id}/microphone/`);
      socketRef.current = socket;

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data) as {
          type?: string;
          text?: string;
          segments?: Array<{ start?: number; time?: string; speaker?: string; text?: string }>;
          message?: string;
          stored?: boolean;
        };
        if (data.type === 'partial_transcript') {
          const segments = (data.segments ?? []).map((segment) => ({
            time: segment.time ?? formatSeconds(Math.round(segment.start ?? elapsedRef.current)),
            speaker: segment.speaker ?? 'Unknown',
            text: segment.text ?? '',
          })).filter((segment) => segment.text);
          if (segments.length) setPreviewSegments(segments);
          setInterimText(data.text ?? '');
        } else if (data.type === 'partial_transcript_error') {
          setSubmitError(data.message ?? 'Live preview transcription failed.');
        } else if (data.type === 'error') {
          setSubmitError(data.message ?? 'Microphone transport failed.');
        } else if (data.type === 'recording_stopped' && data.stored) {
          setCaptureState('submitted');
          stopHardwareStreams();
          setWaveLevels(BASE_WAVE_HEIGHTS.map(() => 16));
        }
      };

      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => {
          socket.send(JSON.stringify({ type: 'start', mime_type: 'audio/webm;codecs=opus' }));
          resolve();
        };
        socket.onerror = () => reject(new Error('Could not connect to the microphone WebSocket.'));
      });

      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0 && socket.readyState === WebSocket.OPEN) socket.send(ev.data);
      };
      recorder.start(5000);
      recorderRef.current = recorder;

      try {
        sessionStorage.setItem('mi_active_recording', 'true');
      } catch {
        // Ignore storage errors.
      }

      // Live audio waveform via Web Audio AnalyserNode
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const audioCtx = new AudioContextCtor();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const updateWave = () => {
          analyser.getByteFrequencyData(freqData);
          const bars = BASE_WAVE_HEIGHTS.map((fallback, idx) => {
            const val = freqData[idx % freqData.length] ?? 0;
            return Math.max(16, Math.min(100, Math.round((val / 255) * 95) || Math.round(fallback * 0.25)));
          });
          setWaveLevels(bars);
          rafRef.current = window.requestAnimationFrame(updateWave);
        };
        rafRef.current = window.requestAnimationFrame(updateWave);
      }

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSeconds(elapsedRef.current);
      }, 1000);

      setCaptureState('recording');
    } catch {
      stopHardwareStreams();
      setMicError(
        'Microphone permission was denied by your browser. Allow microphone access in browser settings and retry.',
      );
    }
  };

  const handleConfirmDiscard = () => {
    setConfirmCancelOpen(false);
    stopHardwareStreams();
    chunksRef.current = [];
    setCaptureState('discarded');
    setWaveLevels(BASE_WAVE_HEIGHTS.map(() => 16));
  };

  const handleStopAndSubmit = async () => {
    if (captureState !== 'recording') return;
    setCaptureState('submitting');
    setSubmitError(null);

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify({ type: 'stop' }));
  };

  const badgeConfig = (() => {
    switch (captureState) {
      case 'recording':
        return { cls: 'bg-light-error-container text-light-on-error-container', label: 'Recording Live', dot: true };
      case 'submitting':
        return { cls: 'bg-processing-container text-on-processing-container', label: 'Submitting', dot: false };
      case 'submitted':
        return { cls: 'bg-success-container text-on-success-container', label: 'Submitted', dot: false };
      case 'discarded':
        return { cls: 'bg-light-surface-container text-light-on-surface-variant', label: 'Discarded', dot: false };
      default:
        return { cls: 'bg-light-surface-container text-light-on-surface', label: 'Ready', dot: false };
    }
  })();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-md"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Meeting Dashboard</span>
        </button>
      </div>

      {/* Microphone Permission Error */}
      {micError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MicOff className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-body text-body-md">{micError}</span>
          </div>
          <button
            type="button"
            onClick={startCapture}
            className="px-3 py-1.5 rounded-lg bg-light-error text-light-on-error hover:bg-light-on-error-container font-label text-label-md whitespace-nowrap cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Submission Error */}
      {submitError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error"
        >
          <span className="font-body text-body-md">{submitError}</span>
        </div>
      )}

      {/* Processing Submission Confirmation Banner */}
      {captureState === 'submitted' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-processing-container text-on-processing-container border border-light-outline-variant"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
            <span className="font-body text-body-md">
              Recording saved and submitted for full-file transcription and speaker diarization.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {createdMeeting && (
              <button
                type="button"
                onClick={() => onOpenMeeting(createdMeeting.id)}
                className="px-3 py-1.5 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                Open Meeting
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      )}

      {/* Live Recording Card */}
      <section
        aria-labelledby="recording-heading"
        className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 sm:p-8 shadow-sm flex flex-col gap-6"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
          <div className="flex flex-wrap items-center gap-3">
            <span
              role="status"
              className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-md ${badgeConfig.cls}`}
            >
              {badgeConfig.dot && (
                <span className="w-2 h-2 rounded-full bg-light-error" aria-hidden="true" />
              )}
              <span>{badgeConfig.label}</span>
            </span>
            <h1 id="recording-heading" className="font-headline text-headline-md text-light-on-surface">
              Live Microphone Capture
            </h1>
          </div>

          <div className="flex items-center gap-2 bg-light-surface-container-low px-3 py-1.5 rounded-lg border border-light-outline-variant">
            <Timer className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
              {formatSeconds(elapsedSeconds)}
            </span>
          </div>
        </header>

        {/* Optional Meeting Title */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="live-meeting-title" className="font-label text-label-md text-light-on-surface">
            Meeting Title (optional)
          </label>
          <input
            id="live-meeting-title"
            type="text"
            disabled={captureState === 'submitting' || captureState === 'submitted'}
            value={meetingTitle}
            onChange={(e) => setMeetingTitle(e.target.value)}
            placeholder="e.g., Weekly Engineering Standup"
            className="w-full rounded-lg border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 disabled:opacity-60"
          />
        </div>

        {/* Audio Waveform */}
        <div className="bg-light-surface-container-low rounded-xl border border-light-outline-variant p-6 flex flex-col items-center justify-center gap-4">
          <div
            className="flex items-center justify-center gap-1.5 h-20 w-full max-w-lg"
            aria-label="Live audio waveform"
          >
            {waveLevels.map((level, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-100 ${
                  captureState === 'recording' ? 'bg-action' : 'bg-light-outline-variant'
                }`}
                style={{ height: `${level}%` }}
              />
            ))}
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant text-center">
            Capturing English audio stream · Full-file transcription and speaker diarization run
            automatically when stopped
          </p>
        </div>

        {/* Partial Live Transcription Preview */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-body text-title-md text-light-on-surface">Live English Preview</h2>
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Partial preview
            </span>
          </div>
          <div className="bg-light-surface-container-low rounded-xl border border-light-outline-variant p-4 min-h-[140px] max-h-56 overflow-y-auto flex flex-col gap-2">
            {previewSegments.length === 0 && !interimText ? (
              <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
                {captureState === 'recording'
                  ? 'Listening for English speech... Partial captions appear here when supported by your browser, and full diarized transcription runs after stopping.'
                  : captureState === 'discarded'
                    ? 'Recording was discarded. Start a new session or return to the dashboard.'
                    : 'Click Start Recording to grant microphone permission and begin capturing your meeting.'}
              </p>
            ) : (
              <>
                {previewSegments.map((seg, idx) => (
                  <p
                    key={`${seg.time}-${idx}`}
                    className="font-body text-body-md text-light-on-surface leading-relaxed"
                  >
                    <span className="font-mono text-mono-sm text-light-on-surface-variant mr-2 tabular-nums">
                      [{seg.time}]
                    </span>
                    {seg.text}
                  </p>
                ))}
                {interimText && (
                  <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant mr-2 tabular-nums">
                      [{formatSeconds(elapsedSeconds)}]
                    </span>
                    {interimText}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer Controls (NO translation control here) */}
        <footer className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-light-outline-variant">
          {captureState === 'ready' || captureState === 'discarded' ? (
            <button
              type="button"
              onClick={startCapture}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-action text-on-action hover:bg-on-action-container font-label text-label-lg whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>{captureState === 'discarded' ? 'Start New Recording' : 'Start Recording'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={captureState !== 'recording'}
                onClick={() => setConfirmCancelOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-light-surface text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-lg whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Cancel Recording</span>
              </button>

              <button
                type="button"
                disabled={captureState !== 'recording'}
                onClick={handleStopAndSubmit}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {captureState === 'submitting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : captureState === 'recording' ? (
                  <Square className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Radio className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{captureState === 'submitting' ? 'Submitting...' : 'Stop Recording'}</span>
              </button>
            </>
          )}
        </footer>
      </section>

      <ConfirmDialog
        open={confirmCancelOpen}
        title="Discard Recording?"
        body="Canceling discards the current unsaved audio recording and partial transcript. No meeting card will be created."
        cancelLabel="Keep Recording"
        confirmLabel="Discard & Exit"
        onCancel={() => setConfirmCancelOpen(false)}
        onConfirm={handleConfirmDiscard}
      />
    </>
  );
}
