import { useEffect } from 'react';
import { MaterialIcon } from './MaterialIcon';

export interface PendingDownloadRequest {
  title: string;
  filename: string;
  formatLabel: string;
  detail?: string;
  onConfirm: () => void | Promise<void>;
}

interface DownloadConfirmModalProps {
  request: PendingDownloadRequest | null;
  onCancel: () => void;
}

export function DownloadConfirmModal({ request, onCancel }: DownloadConfirmModalProps) {
  useEffect(() => {
    if (!request) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [request, onCancel]);

  if (!request) return null;

  async function handleConfirm() {
    if (!request) return;
    const action = request.onConfirm;
    onCancel();
    await action();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-confirm-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#B6D5EA] bg-[#F6FAFE] p-5 shadow-xl text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#DCEEF9] border border-[#B6D5EA] flex items-center justify-center shrink-0">
            <MaterialIcon name="download" className="text-[22px] text-sky-700" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 id="download-confirm-title" className="text-base font-bold text-slate-900">
              Download this file?
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-700">
              Do you want to download <span className="font-semibold text-slate-900">{request.title}</span>?
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[#C1DCEF] bg-[#EDF6FC] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold font-mono text-slate-900 truncate" title={request.filename}>
              {request.filename}
            </p>
            {request.detail && (
              <p className="mt-0.5 text-[11px] text-slate-600">{request.detail}</p>
            )}
          </div>
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded border border-[#B6D5EA] bg-[#F6FAFE] text-sky-800 shrink-0">
            {request.formatLabel}
          </span>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#B6D5EA] bg-[#EDF6FC] text-slate-800 hover:bg-[#DCEEF9] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors cursor-pointer shadow-xs"
          >
            <MaterialIcon name="download" className="text-[16px]" />
            <span>Yes, Download</span>
          </button>
        </div>
      </div>
    </div>
  );
}
