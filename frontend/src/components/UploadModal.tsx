import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, AudioWaveform, FileAudio, Loader2, X } from 'lucide-react';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUpload: (file: File, title?: string) => Promise<void>;
}

const VALID_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.ogg', '.webm'];
const MAX_FILE_BYTES = 250 * 1024 * 1024;

export function UploadModal({ open, onClose, onUpload }: UploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setSelectedFile(null);
      setTitle('');
      setError(null);
      setSubmitting(false);
      if (inputRef.current) inputRef.current.value = '';
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const validateAndSetFile = (file: File | undefined) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const hasValidExt = VALID_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      setSelectedFile(null);
      setError('Unsupported file format. Please choose MP3, WAV, M4A, OGG, or WEBM.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setError('File exceeds the 250 MB upload limit. Please compress or trim the audio.');
      return;
    }
    setError(null);
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
  };

  const clearFile = () => {
    setSelectedFile(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleSubmit = async () => {
    if (!selectedFile || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onUpload(selectedFile, title);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current && !submitting) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        if (!submitting) onClose();
      }}
      onClick={handleBackdropClick}
      aria-labelledby="upload-modal-title"
      aria-describedby="upload-modal-desc"
      className="m-auto rounded-2xl bg-light-surface text-light-on-surface border border-light-outline-variant shadow-xl p-0 w-[calc(100%-2rem)] max-w-lg"
    >
      <header className="flex items-start justify-between gap-4 p-6 border-b border-light-outline-variant">
        <div>
          <h2 id="upload-modal-title" className="font-headline text-title-lg text-light-on-surface">
            Upload Meeting Audio
          </h2>
          <p id="upload-modal-desc" className="font-body text-body-sm text-light-on-surface-variant mt-1">
            Select a meeting recording to transcribe in English and identify speakers.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close dialog"
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </header>

      <div className="p-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="upload-meeting-title" className="font-label text-label-md text-light-on-surface">
            Meeting Title (optional)
          </label>
          <input
            id="upload-meeting-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Sprint Planning Sync"
            className="w-full rounded-lg border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </div>

        <label
          htmlFor="audio-file-input"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            validateAndSetFile(e.dataTransfer.files?.[0]);
          }}
          className={`flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed cursor-pointer transition-colors text-center ${
            isDragging
              ? 'border-light-primary bg-light-surface-container'
              : 'border-light-outline-variant bg-light-surface-container-low hover:border-light-primary'
          }`}
        >
          <span className="w-10 h-10 rounded-full bg-light-surface border border-light-outline-variant flex items-center justify-center text-light-on-surface">
            <FileAudio className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="font-label text-label-lg text-light-on-surface">
            Choose or drop an audio file
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Supported formats: MP3, WAV, M4A, OGG, WEBM (max 250 MB)
          </span>
          <input
            ref={inputRef}
            id="audio-file-input"
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.webm,audio/*"
            className="sr-only"
            onChange={(e) => validateAndSetFile(e.target.files?.[0])}
          />
        </label>

        {selectedFile && (
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex items-center gap-2.5 min-w-0">
              <AudioWaveform className="w-5 h-5 text-light-on-surface shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-label text-label-lg text-light-on-surface truncate">
                  {selectedFile.name}
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearFile}
              disabled={submitting}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error"
            >
              Remove
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-body text-body-sm">{error}</span>
            </div>
            <button
              type="button"
              onClick={clearFile}
              className="px-2.5 py-1 rounded-lg bg-light-error text-light-on-error font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-end gap-2 px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="px-4 py-2 rounded-lg bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!selectedFile || submitting}
          onClick={handleSubmit}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-lg whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Uploading...' : 'Upload and Process'}</span>
        </button>
      </footer>
    </dialog>
  );
}
