import { ActionItem, DiarizationStatus, ExtractedFacts, IndianLanguage, InsightChart, KeyTopic, Meeting, MeetingStatus, TranscriptSegment } from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function csrf(): string | null {
  const match = typeof document === 'undefined' ? null : document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function apiFetch<T>(path: string, init: RequestInit = {}, formData = false): Promise<T> {
  const headers = new Headers(init.headers);
  if (!formData && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = csrf();
  if (token) headers.set('X-CSRFToken', token);
  const response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...init, headers });
  if (!response.ok) {
    const responseText = await response.text();
    try {
      const error = JSON.parse(responseText) as { message?: string; error?: string; detail?: string };
      throw new Error(error.message || error.error || error.detail || `Request failed (${response.status})`);
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Unexpected token') && !error.message.includes('unexpected character')) throw error;
      throw new Error(`Request failed (${response.status} ${response.statusText}). The server returned a non-JSON error response.`);
    }
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

export function normalizeMeeting(raw: Record<string, unknown>): Meeting {
  const pick = <T,>(camel: string, snake: string, fallback: T): T => {
    const value = raw[camel] ?? raw[snake];
    return (value === undefined || value === null ? fallback : value) as T;
  };
  const statuses = new Set<MeetingStatus>(['Completed', 'Processing', 'Queued', 'Recording', 'Failed']);
  const rawStatus = String(raw.status ?? 'Queued');
  const status = statuses.has(rawStatus as MeetingStatus) ? rawStatus as MeetingStatus : 'Queued';
  const diarizationStatuses = new Set<DiarizationStatus>(['Completed', 'Processing', 'Pending', 'Failed']);
  const rawDiarization = String(pick('diarization', 'diarization_status', 'Pending'));
  const diarization = diarizationStatuses.has(rawDiarization as DiarizationStatus) ? rawDiarization as DiarizationStatus : 'Pending';
  return {
    id: String(raw.id ?? ''), title: String(raw.title ?? 'Untitled Meeting'), date: String(raw.date ?? ''), time: String(raw.time ?? ''),
    source: raw.source === 'Live' ? 'Live' : 'File', status, diarization,
    translation: pick<IndianLanguage | null>('translation', 'translated_language', null) || null,
    translationStatus: pick<Meeting['translationStatus']>('translationStatus', 'translation_status', 'Not started'),
    durationLabel: pick('durationLabel', 'duration_label', undefined), fileName: pick('fileName', 'file_name', undefined),
    segments: pick<TranscriptSegment[]>('segments', 'transcript_segments', []),
    translations: pick<Partial<Record<IndianLanguage, TranscriptSegment[]>>>('translations', 'translations', {}),
    summary: String(raw.summary ?? ''), keyDecisions: pick<string[]>('keyDecisions', 'key_decisions', []),
    actionItems: pick<ActionItem[]>('actionItems', 'action_items', []), keyTopics: pick<KeyTopic[]>('keyTopics', 'key_topics', []),
    extractedFacts: pick<ExtractedFacts>('extractedFacts', 'extracted_facts', { dates: 'None noted', amounts: 'None noted', percentages: 'None noted', locations: 'None noted' }),
    charts: pick<InsightChart[]>('charts', 'charts', []), errorMessage: pick<string | undefined>('errorMessage', 'error_message', undefined),
  };
}

export async function listMeetings(): Promise<Meeting[]> {
  const data = await apiFetch<Record<string, unknown>[] | { results: Record<string, unknown>[] }>('/meetings/');
  return (Array.isArray(data) ? data : data.results ?? []).map(normalizeMeeting);
}

export async function getMeeting(id: string): Promise<Meeting | null> {
  return normalizeMeeting(await apiFetch<Record<string, unknown>>(`/meetings/${encodeURIComponent(id)}/`));
}

export async function uploadMeetingAudio(file: File, customTitle?: string): Promise<Meeting> {
  const title = (customTitle?.trim() || file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')).slice(0, 140);
  const body = new FormData(); body.append('audio', file); body.append('title', title);
  return normalizeMeeting(await apiFetch<Record<string, unknown>>('/meetings/upload/', { method: 'POST', body }, true));
}

export async function startLiveMeeting(title: string): Promise<Meeting> {
  const body = new FormData(); body.append('title', title.trim() || 'Live Meeting');
  const data = await apiFetch<{ meeting_id: number }>('/live-meeting/start/', { method: 'POST', body }, true);
  return (await getMeeting(String(data.meeting_id))) as Meeting;
}

export async function deleteMeeting(id: string): Promise<void> { await apiFetch<void>(`/meetings/${encodeURIComponent(id)}/`, { method: 'DELETE' }); }

export async function translateMeeting(id: string, targetLanguage: IndianLanguage): Promise<{ meeting?: Meeting; segments: TranscriptSegment[]; language: IndianLanguage }> {
  let latest = await apiFetch<{ status?: string; meeting?: Record<string, unknown>; segments?: TranscriptSegment[]; language?: IndianLanguage }>(`/meetings/${encodeURIComponent(id)}/translate/`, { method: 'POST', body: JSON.stringify({ language: targetLanguage }) });
  let resolvedByPolling = false;
  if (!latest.segments?.length && latest.status === 'Queued') {
    for (let attempt = 0; attempt < 720; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 5000));
      const state = await apiFetch<{ status: string; language?: IndianLanguage; segments?: TranscriptSegment[]; error?: string }>(`/meetings/${encodeURIComponent(id)}/translate/status/?language=${encodeURIComponent(targetLanguage)}`);
      if (state.status === 'Completed') { latest = { ...latest, ...state }; resolvedByPolling = true; break; }
      if (state.status === 'Failed') throw new Error(state.error || 'Translation failed.');
    }
  }
  return { meeting: !resolvedByPolling && latest.meeting ? normalizeMeeting(latest.meeting) : undefined, segments: latest.segments ?? [], language: latest.language ?? targetLanguage };
}

export async function regenerateMeeting(id: string): Promise<Meeting> {
  return normalizeMeeting(await apiFetch<Record<string, unknown>>(`/meetings/${encodeURIComponent(id)}/regenerate/`, { method: 'POST' }));
}

export function getExportTranscriptUrl(id: string, language?: IndianLanguage | null): string {
  const query = language ? `?language=${encodeURIComponent(language)}` : '';
  return `${API_BASE_URL}/meetings/${encodeURIComponent(id)}/export/${query}`;
}
