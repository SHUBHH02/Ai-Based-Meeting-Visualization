import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: React.ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  body,
  cancelLabel,
  confirmLabel,
  loading = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current && !loading) {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!loading) onCancel();
      }}
      onClick={handleBackdropClick}
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-body"
      className="m-auto rounded-2xl bg-light-surface text-light-on-surface border border-light-outline-variant shadow-xl p-0 w-[calc(100%-2rem)] max-w-md"
    >
      <header className="flex items-center gap-3 p-6 pb-3">
        <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </span>
        <h2 id="confirm-dialog-title" className="font-headline text-title-lg text-light-on-surface">
          {title}
        </h2>
      </header>
      <div id="confirm-dialog-body" className="px-6 pb-6">
        <p className="font-body text-body-md text-light-on-surface-variant">{body}</p>
      </div>
      <footer className="flex items-center justify-end gap-2 px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-2xl">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-error text-light-on-error hover:bg-light-on-error-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error disabled:opacity-45"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>{confirmLabel}</span>
        </button>
      </footer>
    </dialog>
  );
}
