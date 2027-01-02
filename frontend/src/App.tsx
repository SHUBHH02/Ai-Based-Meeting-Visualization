import { useCallback, useEffect, useRef, useState } from 'react';
import { AppRoute, IndianLanguage, Meeting } from './types';
import {
  deleteMeeting,
  getMeeting,
  listMeetings,
  regenerateMeeting,
  startLiveMeeting,
  translateMeeting,
  uploadMeetingAudio,
} from './api/meetingsApi';
import { LayoutShell } from './components/LayoutShell';
import { UploadModal } from './components/UploadModal';
import { Toast } from './components/Toast';
import { DashboardView } from './views/DashboardView';
import { MeetingDetailView } from './views/MeetingDetailView';
import { RecordLiveView } from './views/RecordLiveView';

export default function App() {
  const [route, setRoute] = useState<AppRoute>({ page: 'dashboard' });
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listMeetings();
      setMeetings(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the backend server. Please verify your Django API is running.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  const hasActiveMeetings = meetings.some(
    (meeting) =>
      meeting.status === 'Queued' ||
      meeting.status === 'Processing' ||
      meeting.status === 'Recording' ||
      meeting.diarization === 'Processing',
  );

  useEffect(() => {
    if (!hasActiveMeetings) return undefined;

    const interval = window.setInterval(async () => {
      try {
        const updated = await listMeetings();
        setMeetings(updated);
      } catch {
        // The existing page state remains visible if a refresh temporarily fails.
      }
    }, 5000);

    return () => window.clearInterval(interval);
  }, [hasActiveMeetings]);

  useEffect(() => {
    if (route.page === 'dashboard') {
      document.title = 'Meeting Dashboard — Meeting Intelligence';
    } else if (route.page === 'record') {
      document.title = 'Record Live Meeting — Meeting Intelligence';
    } else {
      document.title = 'Meeting Detail — Meeting Intelligence';
    }
  }, [route.page]);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (!(nextRoute.page === 'detail' && nextRoute.scrollToIntelligence)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenMeeting = useCallback(
    async (meetingId: string) => {
      navigate({ page: 'detail', meetingId });
      const exists = meetings.some((m) => m.id === meetingId);
      if (exists) return;
      setDetailLoading(true);
      try {
        const fetched = await getMeeting(meetingId);
        if (fetched) {
          setMeetings((prev) =>
            prev.some((m) => m.id === fetched.id)
              ? prev.map((m) => (m.id === fetched.id ? fetched : m))
              : [fetched, ...prev],
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to load meeting details.');
      } finally {
        setDetailLoading(false);
      }
    },
    [meetings, navigate, showToast],
  );

  const handleUpload = useCallback(
    async (file: File, title?: string) => {
      const created = await uploadMeetingAudio(file, title);
      setMeetings((prev) => [created, ...prev]);
      showToast(`Uploaded "${created.title}" for transcription.`);
    },
    [showToast],
  );

  const handleStartRecording = useCallback(
    async (title: string) => {
      const created = await startLiveMeeting(title);
      setMeetings((prev) => [created, ...prev]);
      showToast(`Started "${created.title}".`);
      return created;
    },
    [showToast],
  );

  const handleDelete = useCallback(
    async (meetingId: string) => {
      await deleteMeeting(meetingId);
      setMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      showToast('Meeting deleted.');
    },
    [showToast],
  );

  const handleTranslate = useCallback(
    async (meetingId: string, language: IndianLanguage) => {
      const result = await translateMeeting(meetingId, language);
      setMeetings((prev) =>
        prev.map((m) => {
          if (m.id !== meetingId) return m;
          if (result.meeting) return result.meeting;
          return {
            ...m,
            translation: result.language,
            translations: {
              ...m.translations,
              [result.language]: result.segments,
            },
          };
        }),
      );
      showToast(`Translated transcript to ${language}.`);
    },
    [showToast],
  );

  const handleRegenerate = useCallback(
    async (meetingId: string) => {
      const updated = await regenerateMeeting(meetingId);
      setMeetings((prev) => prev.map((m) => (m.id === meetingId ? updated : m)));
    },
    [],
  );

  const activeMeeting =
    route.page === 'detail' ? meetings.find((m) => m.id === route.meetingId) ?? null : null;

  const firstCompletedMeetingId =
    meetings.find((m) => m.status === 'Completed')?.id ?? meetings[0]?.id;

  return (
    <LayoutShell
      route={route}
      onNavigate={navigate}
      firstCompletedMeetingId={firstCompletedMeetingId}
      maxWidthClass={route.page === 'record' ? 'max-w-4xl' : 'max-w-7xl'}
    >
      {route.page === 'dashboard' && (
        <DashboardView
          meetings={meetings}
          loading={loading}
          error={error}
          onRetry={loadMeetings}
          onDismissError={() => setError(null)}
          onOpenUpload={() => setUploadModalOpen(true)}
          onStartRecording={() => navigate({ page: 'record' })}
          onOpenMeeting={handleOpenMeeting}
          onDeleteMeeting={handleDelete}
        />
      )}

      {route.page === 'detail' &&
        (activeMeeting ? (
          <MeetingDetailView
            meeting={activeMeeting}
            scrollToIntelligence={route.scrollToIntelligence}
            onBack={() => navigate({ page: 'dashboard' })}
            onTranslate={handleTranslate}
            onRegenerate={handleRegenerate}
            onToast={showToast}
          />
        ) : (
          <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 shadow-sm text-center flex flex-col items-center gap-4">
            <h1 className="font-headline text-title-lg text-light-on-surface">
              {detailLoading ? 'Loading meeting...' : 'Meeting not found'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              {detailLoading
                ? 'Fetching transcript and intelligence data.'
                : 'This meeting may have been deleted or is unavailable.'}
            </p>
            <button
              type="button"
              onClick={() => navigate({ page: 'dashboard' })}
              className="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg cursor-pointer"
            >
              Back to Meeting Dashboard
            </button>
          </div>
        ))}

      {route.page === 'record' && (
        <RecordLiveView
          onBack={() => navigate({ page: 'dashboard' })}
          onStartRecording={handleStartRecording}
          onOpenMeeting={handleOpenMeeting}
        />
      )}

      <UploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onUpload={handleUpload}
      />

      <Toast message={toastMessage} />
    </LayoutShell>
  );
}
