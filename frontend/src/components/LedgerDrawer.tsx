import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { LedgerEntry, LedgerVerification } from '../types';

interface LedgerDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: LedgerEntry[];
  verification: LedgerVerification;
  onVerify: () => void;
  onTamper: () => void;
  onRestore: () => void;
  busy?: boolean;
}

export function LedgerDrawer({
  open,
  onClose,
  entries,
  verification,
  onVerify,
  onTamper,
  onRestore,
  busy,
}: LedgerDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      closedby="any"
      aria-labelledby="ledger-dialog-title"
      className="w-full rounded-md"
    >
      <div className="flex flex-col max-h-[85dvh]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E2DC] px-5 py-4 bg-[#FFFFFF]">
          <div>
            <h1 id="ledger-dialog-title" className="font-serif-title text-xl font-medium text-[#141413]">
              Tamper-Evident SHA-256 Audit Ledger
            </h1>
            <p className="mt-1 text-xs text-[#57534E]">
              Hash chain proves non-alteration after logging; it does not verify factual truth.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit ledger"
            className="inline-flex items-center justify-center rounded border border-[#E5E2DC] p-2 text-[#57534E] hover:text-[#141413]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-[#E5E2DC] bg-[#F8F7F4] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                verification.valid ? 'bg-[#EAF4EE] text-[#166534]' : 'bg-[#FCEAE6] text-[#9A2B17]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${verification.valid ? 'bg-[#15803D]' : 'bg-[#C23B22]'}`}
                aria-hidden="true"
              />
              {verification.valid
                ? `Chain Valid (${verification.checked_count} blocks verified)`
                : `Tamper Detected at seq #${verification.broken_at_seq}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onVerify}
              className="rounded border border-[#141413] bg-[#141413] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#2B2B29] disabled:opacity-50"
            >
              Verify Hash Chain
            </button>
            {!verification.tamper_active ? (
              <button
                type="button"
                disabled={busy}
                onClick={onTamper}
                className="rounded border border-[#C23B22] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#C23B22] hover:bg-[#FCEAE6] disabled:opacity-50"
              >
                Simulate Tamper
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onRestore}
                className="rounded border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9] disabled:opacity-50"
              >
                Restore Original Payload
              </button>
            )}
          </div>
        </div>

        {!verification.valid && verification.failure_reason && (
          <div className="border-b border-[#E5E2DC] bg-[#FCEAE6] px-5 py-2.5 text-xs text-[#9A2B17] font-medium">
            {verification.failure_reason}
          </div>
        )}

        <div className="overflow-y-auto px-5 py-4 space-y-3 bg-[#FFFFFF]">
          {entries.map((e) => {
            const broken = verification.broken_at_seq === e.seq || e.tampered_overlay;
            return (
              <div
                key={e.seq}
                className={`rounded border p-3 text-xs ${
                  broken ? 'border-[#C23B22] bg-[#FCEAE6]/40' : 'border-[#E5E2DC] bg-[#F8F7F4]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code font-semibold text-[#141413]">#{e.seq}</span>
                    <span className="font-mono-code font-medium text-[#141413]">{e.event_type}</span>
                    <span className="text-[#57534E]">by {e.actor}</span>
                  </div>
                  <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">{e.timestamp}</span>
                </div>
                <div className="mt-2 grid gap-1 font-mono-code text-[11px] text-[#57534E]">
                  <div>prev_hash: {e.prev_hash}</div>
                  <div className="text-[#141413]">event_hash: {e.event_hash}</div>
                </div>
                <pre className="mt-2 overflow-x-auto rounded border border-[#E5E2DC] bg-[#FFFFFF] p-2 font-mono-code text-[11px] text-[#141413]">
                  {JSON.stringify(e.payload, null, 2)}
                </pre>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
