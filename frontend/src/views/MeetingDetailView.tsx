import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileAudio,
  FileCheck2,
  FileText,
  Languages,
  Layers,
  ListChecks,
  Loader2,
  Mic,
  RefreshCw,
  Users,
} from 'lucide-react';
import { ChartBar, INDIAN_LANGUAGES, IndianLanguage, Meeting, TranscriptSegment } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { TranslateModal } from '../components/TranslateModal';
import { downloadChartCsv, downloadTranscriptTxt, formatSeconds } from '../utils/export';
import { getExportTranscriptUrl } from '../api/meetingsApi';

interface MeetingDetailViewProps {
  meeting: Meeting;
  scrollToIntelligence?: boolean;
  onBack: () => void;
  onTranslate: (meetingId: string, language: IndianLanguage) => Promise<void>;
  onRegenerate: (meetingId: string) => Promise<void>;
  onToast: (message: string) => void;
}

const BAR_COLOR_CLASS: Record<ChartBar['colorToken'], string> = {
  primary: 'bg-light-primary',
  action: 'bg-action',
  success: 'bg-success',
  processing: 'bg-processing',
  outline: 'bg-light-outline',
};

type FeedbackState = {
  type: 'info' | 'success' | 'error';
  message: string;
} | null;

export function MeetingDetailView({
  meeting,
  scrollToIntelligence,
  onBack,
  onTranslate,
  onRegenerate,
  onToast,
}: MeetingDetailViewProps) {
  const [expanded, setExpanded] = useState(false);
  const [showingTranslation, setShowingTranslation] = useState(false);
  const [activeLanguage, setActiveLanguage] = useState<IndianLanguage>(
    meeting.translation ?? 'Hindi',
  );
  const [translateModalOpen, setTranslateModalOpen] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [highlightedTimestamp, setHighlightedTimestamp] = useState<string | null>(null);
  const [streamingSegments, setStreamingSegments] = useState<TranscriptSegment[]>([]);
  const [feedback, setFeedback] = useState<FeedbackState>(
    meeting.errorMessage ? { type: 'error', message: meeting.errorMessage } : null,
  );

  useEffect(() => {
    setExpanded(false);
    setShowingTranslation(false);
    setActiveLanguage(meeting.translation ?? 'Hindi');
    setFeedback(meeting.errorMessage ? { type: 'error', message: meeting.errorMessage } : null);
  }, [meeting.id, meeting.errorMessage, meeting.translation]);

  useEffect(() => {
    if (meeting.status !== 'Queued' && meeting.status !== 'Processing') return undefined;

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(
      `${protocol}://${window.location.host}/ws/meetings/${meeting.id}/transcription/`,
    );

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          type?: string;
          segment?: { start?: number; text?: string };
        };
        if (data.type !== 'transcription_segment' || !data.segment?.text) return;
        const segment = data.segment;
        setStreamingSegments((previous) => [
          ...previous,
          {
            time: formatSeconds(Math.round(segment.start ?? 0)),
            speaker: 'Transcription',
            text: segment.text,
          },
        ]);
      } catch {
        // Ignore malformed transport messages; the next server refresh remains authoritative.
      }
    };

    return () => socket.close();
  }, [meeting.id, meeting.status]);

  useEffect(() => {
    setStreamingSegments([]);
  }, [meeting.id]);

  useEffect(() => {
    if (meeting.status === 'Completed' && meeting.segments.length > 0) {
      setStreamingSegments([]);
    }
  }, [meeting.status, meeting.segments.length]);

  useEffect(() => {
    if (!scrollToIntelligence) return;
    const el = document.getElementById('intelligence-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scrollToIntelligence, meeting.id]);

  const sourceSegments = streamingSegments.length > 0 ? streamingSegments : meeting.segments;
  const activeSegments =
    showingTranslation && meeting.translations[activeLanguage]?.length
      ? meeting.translations[activeLanguage]!
      : sourceSegments;

  const visibleSegments = expanded ? activeSegments : activeSegments.slice(0, 4);
  const activeLanguageOption = INDIAN_LANGUAGES.find((l) => l.value === activeLanguage);

  const handleConfirmTranslate = async (language: IndianLanguage) => {
    setTranslateModalOpen(false);
    setTranslating(true);
    setActiveLanguage(language);
    setFeedback({
      type: 'info',
      message: `Translation to ${language} queued and processing...`,
    });
    try {
      await onTranslate(meeting.id, language);
      setActiveLanguage(language);
      setShowingTranslation(true);
      setFeedback({ type: 'success', message: `Translation to ${language} completed.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : `Translation to ${language} failed. English transcript remains unchanged.`,
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleRegenerateClick = async () => {
    setRegenerating(true);
    setFeedback({
      type: 'info',
      message:
        'Regenerating English transcript from existing audio... Previous transcript remains visible until ready.',
    });
    try {
      await onRegenerate(meeting.id);
      setFeedback({ type: 'success', message: 'Transcript regeneration requested successfully.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Regeneration failed. Your previous successful transcript is preserved.',
      });
    } finally {
      setRegenerating(false);
    }
  };

  const handleDownloadTxt = () => {
    if (activeSegments.length === 0) {
      const backendUrl = getExportTranscriptUrl(
        meeting.id,
        showingTranslation ? activeLanguage : null,
      );
      if (backendUrl) {
        window.location.href = backendUrl;
        return;
      }
      onToast('No transcript lines available to download yet.');
      return;
    }

    downloadTranscriptTxt(
      meeting.title,
      activeSegments,
      showingTranslation ? activeLanguage : null,
    );
    const label = showingTranslation ? `${activeLanguage} translation TXT` : 'English transcript TXT';
    onToast(`Downloaded ${label} with speaker labels`);
  };

  const jumpToTranscript = (timestamp: string) => {
    setShowingTranslation(false);
    setExpanded(true);
    setHighlightedTimestamp(timestamp);

    window.setTimeout(() => {
      const el = document.getElementById(`seg-${timestamp}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);

    window.setTimeout(() => {
      setHighlightedTimestamp((curr) => (curr === timestamp ? null : curr));
    }, 2200);
  };

  const handleExportChart = (chartIdx: number) => {
    const chart = meeting.charts[chartIdx];
    if (!chart) return;
    downloadChartCsv(chart);
    onToast(`Exported "${chart.title}" as CSV`);
  };

  return (
    <>
      {/* Breadcrumb Back */}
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

      {/* Meeting Header Card */}
      <section
        aria-labelledby="meeting-detail-title"
        className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface">
                {meeting.source === 'Live' ? (
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <FileAudio className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{meeting.source}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {meeting.date} · {meeting.time}
              </span>
              {meeting.durationLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{meeting.durationLabel}</span>
                </>
              )}
            </div>
            <h1
              id="meeting-detail-title"
              className="font-headline text-headline-lg text-light-on-surface text-balance"
            >
              {meeting.title}
            </h1>
            {meeting.fileName && (
              <p className="font-mono text-mono-sm text-light-on-surface-variant">
                {meeting.fileName}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={meeting.status} labelPrefix="Transcription" />
            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${
                meeting.diarization === 'Completed'
                  ? 'bg-success-container text-on-success-container'
                  : meeting.diarization === 'Failed'
                    ? 'bg-light-error-container text-light-on-error-container'
                    : meeting.diarization === 'Processing'
                      ? 'bg-processing-container text-on-processing-container'
                      : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Diarization: {meeting.diarization}</span>
            </span>
            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${
                translating || meeting.translationStatus === 'Queued' || meeting.translationStatus === 'Processing'
                  ? 'bg-processing-container text-on-processing-container'
                  : meeting.translation
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {translating || meeting.translationStatus === 'Queued' || meeting.translationStatus === 'Processing'
                  ? `Translation: Processing (${activeLanguage})`
                  : meeting.translation && meeting.translationStatus === 'Completed'
                    ? `Translation: ${meeting.translation} Completed`
                    : 'Translation: Not Started'}
              </span>
            </span>
          </div>
        </div>

        {/* Status Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border ${
              feedback.type === 'success'
                ? 'bg-success-container text-on-success-container border-light-outline-variant'
                : feedback.type === 'error'
                  ? 'bg-light-error-container text-light-on-error-container border-light-error'
                  : 'bg-processing-container text-on-processing-container border-light-outline-variant'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : feedback.type === 'error' ? (
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
              )}
              <span className="font-body text-body-md">{feedback.message}</span>
            </div>
            {feedback.type === 'error' && (
              <button
                type="button"
                onClick={handleRegenerateClick}
                className="px-3 py-1.5 rounded-lg bg-light-error text-light-on-error font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </section>

      {/* Transcript / Translated Transcript Section */}
      <section
        aria-labelledby="transcript-section-heading"
        className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="transcript-section-heading"
              className="font-headline text-headline-md text-light-on-surface"
            >
              {showingTranslation ? 'Translated Transcript' : 'Transcript'}
            </h2>
            {showingTranslation && (
              <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                {activeLanguageOption?.displayLabel ?? activeLanguage}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-md whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{showingTranslation ? 'Download Translation as TXT' : 'Download as TXT'}</span>
            </button>

            <button
              type="button"
              disabled={translating || meeting.segments.length === 0}
              onClick={() => setTranslateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-md whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Languages className="w-4 h-4" aria-hidden="true" />
              <span>Translate</span>
            </button>

            <button
              type="button"
              disabled={regenerating}
              onClick={handleRegenerateClick}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-action text-on-action hover:bg-on-action-container font-label text-label-md whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RefreshCw
                className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Regenerate Transcript</span>
            </button>
          </div>
        </header>

        <div className="flex flex-col gap-2.5 bg-light-surface-container-low rounded-xl border border-light-outline-variant p-4">
          {activeSegments.length === 0 ? (
            <p className="font-body text-body-md text-light-on-surface-variant py-4 text-center">
              No transcript segments are available yet. Once your Django worker finishes processing,
              diarized lines will appear here.
            </p>
          ) : (
            visibleSegments.map((seg, idx) => {
              const isHighlighted = highlightedTimestamp === seg.time;
              return (
                <div
                  key={`${seg.time}-${idx}`}
                  id={`seg-${seg.time}`}
                  className={`flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 p-2 rounded-lg transition-colors ${
                    isHighlighted ? 'bg-action-container' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {seg.time}
                    </span>
                    <span className="font-label text-label-md text-light-on-surface">
                      {seg.speaker}:
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface leading-relaxed">
                    {seg.text}
                  </p>
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {activeSegments.length > 4 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-md whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span>{expanded ? 'Show Less' : 'Show More'}</span>
              {expanded ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span />
          )}

          {showingTranslation ? (
            <button
              type="button"
              onClick={() => setShowingTranslation(false)}
              className="text-light-on-surface-variant hover:text-light-on-surface underline font-label text-label-md cursor-pointer"
            >
              View Original English Transcript
            </button>
          ) : (
            meeting.translation &&
            meeting.translations[meeting.translation]?.length && (
              <button
                type="button"
                onClick={() => {
                  setActiveLanguage(meeting.translation!);
                  setShowingTranslation(true);
                }}
                className="text-light-on-surface-variant hover:text-light-on-surface underline font-label text-label-md cursor-pointer"
              >
                View {meeting.translation} Translation
              </button>
            )
          )}
        </div>
      </section>

      {/* Meeting Intelligence Section */}
      <section
        id="intelligence-section"
        aria-labelledby="intelligence-heading"
        className="flex flex-col gap-6 pb-8"
      >
        <div className="flex flex-col gap-1">
          <h2
            id="intelligence-heading"
            className="font-headline text-headline-lg text-light-on-surface"
          >
            Meeting Intelligence
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Structured summary, action items, key topics, extracted facts, and dynamic charts
            derived from the English transcript.
          </p>
        </div>

        {/* Summary & Action Items */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4 h-full">
            <header className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-light-on-surface" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-light-on-surface">Summary</h3>
            </header>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              {meeting.summary || 'Summary will appear once transcription completes.'}
            </p>
            {meeting.keyDecisions.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-3 border-t border-light-outline-variant">
                <h4 className="font-label text-label-md text-light-on-surface">Key Decisions</h4>
                <ul className="list-disc list-inside text-body-sm text-light-on-surface-variant flex flex-col gap-1">
                  {meeting.keyDecisions.map((decision, idx) => (
                    <li key={idx}>{decision}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4 h-full">
            <header className="flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-action" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-light-on-surface">Action Items</h3>
            </header>
            {meeting.actionItems.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                No action items extracted for this meeting.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {meeting.actionItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <p className="font-body text-body-md text-light-on-surface">{item.task}</p>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {item.owner} · Due {item.dueDate} · {item.confidence}% confidence
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToTranscript(item.timestamp)}
                      className="px-2.5 py-1 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      View in Transcript
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>

        {/* Key Topics & Extracted Facts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4 h-full">
            <header className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-light-on-surface" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-light-on-surface">Key Topics</h3>
            </header>
            {meeting.keyTopics.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                No recurring topics detected yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {meeting.keyTopics.map((topic, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-lg text-light-on-surface">
                        {topic.name}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
                        {topic.mentions} mentions
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {topic.speakers}
                    </p>
                    <button
                      type="button"
                      onClick={() => jumpToTranscript(topic.timestamp)}
                      className="self-start text-light-primary underline font-label text-label-sm mt-1 cursor-pointer tabular-nums"
                    >
                      Jump to {topic.timestamp}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4 h-full">
            <header className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-light-on-surface" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-light-on-surface">Extracted Facts</h3>
            </header>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Dates
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {meeting.extractedFacts.dates}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Amounts
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {meeting.extractedFacts.amounts}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Percentages
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {meeting.extractedFacts.percentages}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Locations
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {meeting.extractedFacts.locations}
                </span>
              </div>
            </div>
          </article>
        </div>

        {/* Dynamic Charts */}
        {meeting.charts.length === 0 ? (
          <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 shadow-sm text-center flex flex-col items-center gap-2">
            <BarChart3 className="w-7 h-7 text-light-on-surface-variant" aria-hidden="true" />
            <p className="font-body text-body-lg text-light-on-surface">
              No chartable numerical trends were found in this meeting.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {meeting.charts.map((chart, idx) => (
              <article
                key={`${chart.title}-${idx}`}
                className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col justify-between gap-4 h-full"
              >
                <header className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {chart.kicker}
                    </span>
                    <h3 className="font-headline text-title-lg text-light-on-surface text-balance">
                      {chart.title}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                      {chart.description}
                    </p>
                  </div>
                  <span className="font-label text-label-sm text-on-success-container bg-success-container px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
                    {chart.badge}
                  </span>
                </header>

                <div className="flex flex-col gap-3 py-2">
                  {chart.bars.map((bar, bIdx) => (
                    <div key={`${bar.label}-${bIdx}`} className="flex items-center gap-3">
                      <span className="w-28 font-label text-label-md text-light-on-surface truncate">
                        {bar.label}
                      </span>
                      <div className="flex-1 h-6 rounded-md bg-light-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-md transition-all duration-300 ${BAR_COLOR_CLASS[bar.colorToken]}`}
                          style={{ width: `${Math.max(4, Math.min(100, bar.percent))}%` }}
                        />
                      </div>
                      <span className="w-16 text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                        {bar.valueLabel}
                      </span>
                    </div>
                  ))}
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-light-outline-variant">
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {chart.sourceLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => jumpToTranscript(chart.sourceTimestamp)}
                      className="px-2.5 py-1 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap cursor-pointer"
                    >
                      View Source
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportChart(idx)}
                      className="px-2.5 py-1 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-sm whitespace-nowrap cursor-pointer"
                    >
                      Export Data
                    </button>
                  </div>
                </footer>
              </article>
            ))}
          </div>
        )}
      </section>

      <TranslateModal
        open={translateModalOpen}
        defaultLanguage={activeLanguage}
        loading={translating}
        onClose={() => setTranslateModalOpen(false)}
        onConfirm={handleConfirmTranslate}
      />
    </>
  );
}
