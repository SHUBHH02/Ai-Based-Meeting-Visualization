interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-lg bg-light-primary text-light-on-primary shadow-lg font-label text-label-md max-w-sm"
    >
      {message}
    </div>
  );
}
