import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  FileAudio,
  FolderOpen,
  Languages,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Meeting } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface DashboardViewProps {
  meetings: Meeting[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onDismissError: () => void;
  onOpenUpload: () => void;
  onStartRecording: () => void;
  onOpenMeeting: (meetingId: string) => void;
  onDeleteMeeting: (meetingId: string) => Promise<void>;
}

type StatusFilter = 'All' | 'Completed' | 'Processing' | 'Failed';
const PAGE_SIZE = 9;
const FILTER_OPTIONS: StatusFilter[] = ['All', 'Completed', 'Processing', 'Failed'];

export function DashboardView({
  meetings,
  loading,
  error,
  onRetry,
  onDismissError,
  onOpenUpload,
  onStartRecording,
  onOpenMeeting,
  onDeleteMeeting,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState<Meeting | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [recordingLocked, setRecordingLocked] = useState(false);

  useEffect(() => {
    try {
      setRecordingLocked(sessionStorage.getItem('mi_active_recording') === 'true');
    } catch {
      setRecordingLocked(false);
    }
  }, []);

  const stats = useMemo(
    () => ({
      total: meetings.length,
      completed: meetings.filter((m) => m.status === 'Completed').length,
      processing: meetings.filter(
        (m) => m.status === 'Processing' || m.status === 'Queued' || m.status === 'Recording',
      ).length,
      diarization: meetings.filter((m) => m.diarization === 'Completed').length,
      translations: meetings.filter((m) => Boolean(m.translation)).length,
    }),
    [meetings],
  );

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings.filter((m) => {
      if (statusFilter === 'Completed' && m.status !== 'Completed') return false;
      if (
        statusFilter === 'Processing' &&
        m.status !== 'Processing' &&
        m.status !== 'Queued' &&
        m.status !== 'Recording'
      ) {
        return false;
      }
      if (statusFilter === 'Failed' && m.status !== 'Failed') return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.source.toLowerCase().includes(q) ||
        (m.translation && m.translation.toLowerCase().includes(q)) ||
        (m.fileName && m.fileName.toLowerCase().includes(q))
      );
    });
  }, [meetings, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMeetings.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, filteredMeetings.length);
  const pageItems = filteredMeetings.slice(startIndex, endIndex);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteMeeting(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const hasFilters = searchQuery.trim().length > 0 || statusFilter !== 'All';

  return (
    <>
      {/* Non-blocking API / Worker Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CloudOff className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-body text-body-md">{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 rounded-lg bg-light-error text-light-on-error hover:bg-light-on-error-container font-label text-label-md whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-light-surface/40 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Header Section */}
      <section aria-labelledby="dashboard-title" className="flex flex-col gap-1.5">
        <h1
          id="dashboard-title"
          className="font-headline text-display-lg-mobile sm:text-display-lg text-light-on-surface text-balance"
        >
          Meeting Dashboard
        </h1>
        <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
          Upload a meeting audio file or record a live session to generate English transcripts,
          speaker diarization, and optional Indian language translations.
        </p>
      </section>

      {/* 5-Column Statistics Section */}
      <section
        aria-label="Meeting statistics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-stretch"
      >
        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3 h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md text-light-on-surface-variant">
              Total Meetings
            </h2>
            <span className="w-8 h-8 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0">
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {stats.total}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Uploaded &amp; live audio
            </p>
          </div>
        </article>

        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3 h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md text-light-on-surface-variant">Completed</h2>
            <span className="w-8 h-8 rounded-lg bg-success-container flex items-center justify-center text-on-success-container shrink-0">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {stats.completed}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Ready to read &amp; export
            </p>
          </div>
        </article>

        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3 h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md text-light-on-surface-variant">Processing</h2>
            <span className="w-8 h-8 rounded-lg bg-processing-container flex items-center justify-center text-on-processing-container shrink-0">
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {stats.processing}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Queued or transcribing
            </p>
          </div>
        </article>

        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3 h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md text-light-on-surface-variant">
              Diarization Done
            </h2>
            <span className="w-8 h-8 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0">
              <Users className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {stats.diarization}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Speakers separated
            </p>
          </div>
        </article>

        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3 h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-md text-light-on-surface-variant">Translations</h2>
            <span className="w-8 h-8 rounded-lg bg-action-container flex items-center justify-center text-on-action-container shrink-0">
              <Languages className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {stats.translations}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Indian language outputs
            </p>
          </div>
        </article>
      </section>

      {/* Primary Action Cards */}
      <section
        aria-label="Primary meeting actions"
        className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch"
      >
        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col justify-between gap-6 h-full">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 rounded-xl bg-light-surface-container text-light-on-surface flex items-center justify-center shrink-0">
              <FileAudio className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Upload Meeting Audio
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                Upload an audio file to generate an English transcript and speaker diarization.
              </p>
            </div>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-light-outline-variant">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              MP3, WAV, M4A, OGG, WEBM
            </span>
            <button
              type="button"
              onClick={onOpenUpload}
              className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload File</span>
            </button>
          </footer>
        </article>

        <article className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm flex flex-col justify-between gap-6 h-full">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 rounded-xl bg-action-container text-on-action-container flex items-center justify-center shrink-0">
              <Mic className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Record Live Meeting
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                Record audio through the browser microphone.
              </p>
            </div>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-light-outline-variant">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {recordingLocked
                ? 'Recording currently active in another tab'
                : 'One active session at a time'}
            </span>
            <button
              type="button"
              disabled={recordingLocked}
              onClick={onStartRecording}
              className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-action text-on-action hover:bg-on-action-container font-label text-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>Start Recording</span>
            </button>
          </footer>
        </article>
      </section>

      {/* Recent Meetings List */}
      <section aria-labelledby="meetings-heading" className="flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 id="meetings-heading" className="font-headline text-headline-lg text-light-on-surface">
              Recent Meetings
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {filteredMeetings.length === 0
                ? '0 meetings'
                : `Showing ${startIndex + 1}–${endIndex} of ${filteredMeetings.length} meetings`}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="meeting-search-input" className="sr-only">
                Search meetings
              </label>
              <input
                id="meeting-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meetings..."
                className="w-full sm:w-60 rounded-lg border border-light-outline-variant bg-light-surface pl-9 pr-3 py-2 font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
              />
            </div>

            <div
              role="group"
              aria-label="Filter meetings by status"
              className="flex items-center gap-1 p-1 bg-light-surface-container rounded-lg shrink-0 overflow-x-auto"
            >
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setStatusFilter(option)}
                  aria-pressed={statusFilter === option}
                  className={`px-3 py-1.5 rounded-md font-label text-label-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    statusFilter === option
                      ? 'bg-light-surface text-light-on-surface shadow-xs'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 min-h-[264px] flex flex-col justify-between animate-pulse"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex justify-between">
                    <div className="h-5 w-14 rounded bg-light-surface-container" />
                    <div className="h-5 w-24 rounded-full bg-light-surface-container" />
                  </div>
                  <div className="h-6 w-4/5 rounded bg-light-surface-container" />
                  <div className="h-4 w-2/5 rounded bg-light-surface-container" />
                </div>
                <div className="h-10 w-full rounded-lg bg-light-surface-container" />
              </div>
            ))}
          </div>
        ) : pageItems.length === 0 ? (
          /* Empty State */
          <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 shadow-sm text-center flex flex-col items-center gap-4">
            <span className="w-12 h-12 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface-variant">
              <MicOff className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1 max-w-md">
              <h3 className="font-headline text-title-lg text-light-on-surface">
                {hasFilters ? 'No matching meetings' : 'No meetings available'}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {hasFilters
                  ? 'Try adjusting your search query or clearing the status filter.'
                  : 'Upload an audio file or record a live meeting to generate your first English transcript and speaker diarization.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('All');
                  }}
                  className="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg cursor-pointer"
                >
                  Clear Filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenUpload}
                    className="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg cursor-pointer"
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={onStartRecording}
                    className="px-4 py-2 rounded-lg bg-action text-on-action hover:bg-on-action-container font-label text-label-lg cursor-pointer"
                  >
                    Start Recording
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          /* Cards Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {pageItems.map((m) => (
              <article
                key={m.id}
                className="bg-light-surface rounded-2xl border border-light-outline-variant p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-4 min-h-[264px]"
              >
                <header className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      {m.source === 'Live' ? (
                        <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <FileAudio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{m.source}</span>
                    </span>
                    <StatusBadge status={m.status} />
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenMeeting(m.id)}
                    className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-md cursor-pointer"
                  >
                    <h3 className="font-headline text-title-lg text-light-on-surface group-hover:underline text-balance">
                      {m.title}
                    </h3>
                  </button>

                  <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {m.date} · {m.time}
                  </p>
                </header>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-label text-label-sm text-light-on-surface-variant">
                  <span>Diarization: {m.diarization}</span>
                  {m.translation && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-on-success-container font-semibold">
                        {m.translation} Translation
                      </span>
                    </>
                  )}
                </div>

                <footer className="flex items-center gap-2 pt-3 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => onOpenMeeting(m.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-md whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    View Transcription
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(m)}
                    aria-label={`Delete ${m.title}`}
                    className="inline-flex items-center justify-center px-3 py-2 rounded-lg bg-light-surface text-light-error border border-light-outline-variant hover:bg-light-error-container transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </footer>
              </article>
            ))}
          </div>
        )}

        {/* Pagination Bar */}
        {!loading && filteredMeetings.length > PAGE_SIZE && (
          <nav
            aria-label="Meetings pagination"
            className="flex items-center justify-between pt-4 border-t border-light-outline-variant"
          >
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              Page {safePage} of {totalPages}
            </span>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Meeting?"
        body={
          <>
            Deleting <strong className="text-light-on-surface">{pendingDelete?.title}</strong>{' '}
            permanently removes all meeting data, transcripts, translations, and the associated
            audio file. This action cannot be undone.
          </>
        }
        cancelLabel="Cancel"
        confirmLabel="Delete Meeting"
        loading={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
