import React, { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { INDIAN_LANGUAGES, IndianLanguage } from '../types';

interface TranslateModalProps {
  open: boolean;
  defaultLanguage: IndianLanguage;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (language: IndianLanguage) => void;
}

export function TranslateModal({
  open,
  defaultLanguage,
  loading = false,
  onClose,
  onConfirm,
}: TranslateModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<IndianLanguage>(defaultLanguage);

  useEffect(() => {
    setSelectedLanguage(defaultLanguage);
  }, [defaultLanguage, open]);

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
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!loading) onClose();
      }}
      onClick={handleBackdropClick}
      aria-labelledby="translate-modal-title"
      aria-describedby="translate-modal-desc"
      className="m-auto rounded-2xl bg-light-surface text-light-on-surface border border-light-outline-variant shadow-xl p-0 w-[calc(100%-2rem)] max-w-md"
    >
      <header className="flex items-start justify-between gap-4 p-6 border-b border-light-outline-variant">
        <div>
          <h2 id="translate-modal-title" className="font-headline text-title-lg text-light-on-surface">
            Translate Transcript
          </h2>
          <p id="translate-modal-desc" className="font-body text-body-sm text-light-on-surface-variant mt-1">
            Choose an Indian language. English remains the authoritative source transcript.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close dialog"
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </header>

      <div className="p-6 flex flex-col gap-2">
        <label htmlFor="target-lang-select" className="font-label text-label-md text-light-on-surface">
          Target Language
        </label>
        <select
          id="target-lang-select"
          value={selectedLanguage}
          onChange={(e) => setSelectedLanguage(e.target.value as IndianLanguage)}
          className="w-full rounded-lg border border-light-outline-variant bg-light-surface px-3 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
        >
          {INDIAN_LANGUAGES.map((lang) => (
            <option key={lang.value} value={lang.value}>
              {lang.displayLabel}
            </option>
          ))}
        </select>
      </div>

      <footer className="flex items-center justify-end gap-2 px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => onConfirm(selectedLanguage)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>Start Translation</span>
        </button>
      </footer>
    </dialog>
  );
}
