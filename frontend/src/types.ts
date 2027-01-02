export type MeetingStatus = 'Completed' | 'Processing' | 'Queued' | 'Recording' | 'Failed';
export type DiarizationStatus = 'Completed' | 'Processing' | 'Pending' | 'Failed';
export type MeetingSource = 'File' | 'Live';

export type IndianLanguage =
  | 'Hindi'
  | 'Tamil'
  | 'Telugu'
  | 'Kannada'
  | 'Malayalam'
  | 'Bengali'
  | 'Marathi'
  | 'Gujarati';

export interface LanguageOption {
  value: IndianLanguage;
  nativeLabel: string;
  displayLabel: string;
}

export const INDIAN_LANGUAGES: LanguageOption[] = [
  { value: 'Hindi', nativeLabel: 'हिन्दी', displayLabel: 'Hindi (हिन्दी)' },
  { value: 'Tamil', nativeLabel: 'தமிழ்', displayLabel: 'Tamil (தமிழ்)' },
  { value: 'Telugu', nativeLabel: 'తెలుగు', displayLabel: 'Telugu (తెలుగు)' },
  { value: 'Kannada', nativeLabel: 'ಕನ್ನಡ', displayLabel: 'Kannada (ಕನ್ನಡ)' },
  { value: 'Malayalam', nativeLabel: 'മലയാളം', displayLabel: 'Malayalam (മലയാളം)' },
  { value: 'Bengali', nativeLabel: 'বাংলা', displayLabel: 'Bengali (বাংলা)' },
  { value: 'Marathi', nativeLabel: 'मराठी', displayLabel: 'Marathi (मराठी)' },
  { value: 'Gujarati', nativeLabel: 'ગુજરાતી', displayLabel: 'Gujarati (ગુજરાતી)' },
];

export interface TranscriptSegment {
  time: string;
  speaker: string;
  text: string;
}

export interface ActionItem {
  task: string;
  owner: string;
  dueDate: string;
  confidence: number;
  timestamp: string;
}

export interface KeyTopic {
  name: string;
  mentions: number;
  speakers: string;
  timestamp: string;
}

export interface ExtractedFacts {
  dates: string;
  amounts: string;
  percentages: string;
  locations: string;
}

export interface ChartBar {
  label: string;
  valueLabel: string;
  percent: number;
  colorToken: 'primary' | 'action' | 'success' | 'processing' | 'outline';
}

export interface InsightChart {
  kicker: string;
  title: string;
  description: string;
  badge: string;
  sourceLabel: string;
  sourceTimestamp: string;
  bars: ChartBar[];
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  time: string;
  source: MeetingSource;
  status: MeetingStatus;
  diarization: DiarizationStatus;
  translation: IndianLanguage | null;
  translationStatus?: 'Not started' | 'Queued' | 'Processing' | 'Completed' | 'Failed';
  durationLabel?: string;
  fileName?: string;
  segments: TranscriptSegment[];
  translations: Partial<Record<IndianLanguage, TranscriptSegment[]>>;
  summary: string;
  keyDecisions: string[];
  actionItems: ActionItem[];
  keyTopics: KeyTopic[];
  extractedFacts: ExtractedFacts;
  charts: InsightChart[];
  errorMessage?: string;
}

export type AppRoute =
  | { page: 'dashboard' }
  | { page: 'detail'; meetingId: string; scrollToIntelligence?: boolean }
  | { page: 'record' };
