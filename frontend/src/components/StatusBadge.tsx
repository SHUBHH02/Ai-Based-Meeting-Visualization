import { AlertCircle, CheckCircle2, Clock, Disc, Loader2 } from 'lucide-react';
import { MeetingStatus } from '../types';

interface StatusBadgeProps {
  status: MeetingStatus;
  labelPrefix?: string;
}

const STATUS_STYLES: Record<
  MeetingStatus,
  { cls: string; Icon: typeof CheckCircle2; spin?: boolean }
> = {
  Completed: {
    cls: 'bg-success-container text-on-success-container',
    Icon: CheckCircle2,
  },
  Processing: {
    cls: 'bg-processing-container text-on-processing-container',
    Icon: Loader2,
    spin: true,
  },
  Queued: {
    cls: 'bg-action-container text-on-action-container',
    Icon: Clock,
  },
  Recording: {
    cls: 'bg-light-error-container text-light-on-error-container',
    Icon: Disc,
  },
  Failed: {
    cls: 'bg-light-error-container text-light-on-error-container',
    Icon: AlertCircle,
  },
};

export function StatusBadge({ status, labelPrefix }: StatusBadgeProps) {
  const { cls, Icon, spin } = STATUS_STYLES[status];
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${cls}`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{labelPrefix ? `${labelPrefix}: ${status}` : status}</span>
    </span>
  );
}
