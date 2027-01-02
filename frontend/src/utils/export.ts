import { InsightChart, TranscriptSegment } from '../types';

export function formatSeconds(totalSeconds: number): string {
  const hrs = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'meeting'
  );
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadTranscriptTxt(
  title: string,
  segments: TranscriptSegment[],
  languageLabel?: string | null,
): void {
  const header = [
    title,
    languageLabel ? `Language: ${languageLabel}` : 'Language: English (Source)',
    '------------------------------------------------------------',
    '',
  ];
  const body = segments.map((s) => `[${s.time}] ${s.speaker}: ${s.text}`);
  const suffix = languageLabel ? languageLabel.toLowerCase() : 'english';
  triggerDownload(
    [...header, ...body].join('\n'),
    `${slugifyFilename(title)}_${suffix}_transcript.txt`,
    'text/plain;charset=utf-8',
  );
}

export function downloadChartCsv(chart: InsightChart): void {
  const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const rows = [
    ['Label', 'Value', 'Percent'].join(','),
    ...chart.bars.map((bar) =>
      [escapeCsv(bar.label), escapeCsv(bar.valueLabel), bar.percent].join(','),
    ),
  ];
  triggerDownload(
    rows.join('\n'),
    `${slugifyFilename(chart.title)}.csv`,
    'text/csv;charset=utf-8',
  );
}
