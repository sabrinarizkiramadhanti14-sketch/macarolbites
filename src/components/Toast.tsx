import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:w-96 z-50 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg shadow-lg border text-sm transition-all ${
            toast.type === 'error'
              ? 'bg-white border-[#8C1D2C]/25 text-[#2A1F1D]'
              : toast.type === 'success'
                ? 'bg-[#2A1F1D] border-[#2A1F1D] text-white'
                : 'bg-[#F5EFE6] border-[#E6DBD0] text-[#2A1F1D]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#8C1D2C] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                toast.type === 'success' ? 'text-[#F5EFE6]' : 'text-[#6B1626]'
              }`}
            />
          )}
          <p className="flex-1 leading-snug">{toast.text}</p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="opacity-60 hover:opacity-100 shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
