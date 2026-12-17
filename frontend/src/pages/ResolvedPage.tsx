import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { GlassButton, GlassCard, GlassCounter } from '@/components/liquid-glass';
import { LedgerDrawer } from '../components/LedgerDrawer';
import { StatusPill } from '../components/StatusPill';
import { StepProgress } from '../components/StepProgress';
import { api } from '../lib/api';
import type { CaseDetail } from '../types';

export function ResolvedPage({ onCaseActive }: { onCaseActive: (id: string) => void }) {
  const { id } = useParams<{ id: string }>();
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!id) return;
    onCaseActive(id);
    api.getCase(id)
      .then((c) => {
        if (!cancelled) setCaseData(c);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Failed to load case.');
      });
    return () => {
      cancelled = true;
    };
  }, [id, onCaseActive]);

  if (error) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#C23B22]">
        {error}
      </main>
    );
  }

  if (!caseData) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#57534E]">
        Loading forensic summary...
      </main>
    );
  }

  const orgCount = caseData.tickets.length;

  return (
    <>
      <StepProgress caseId={caseData.id} currentStep="resolved" status={caseData.status} />
      <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6 space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E5E2DC] pb-5">
          <div>
            <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
              Stage 8: Effort Telemetry &amp; Forensic Evidence Record
            </p>
            <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
              Forensic Closure &amp; Audit Summary
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <GlassButton size="md" material="clear" onClick={() => setLedgerOpen(true)}>
              Inspect Hash Chain
            </GlassButton>
            <GlassButton
              size="md"
              material="tinted"
              className="bg-[#C23B22] text-[#FFFFFF]"
              onClick={() => api.downloadForensicPdf(caseData.id)}
            >
              Download PDF Forensic Pack
            </GlassButton>
          </div>
        </div>

        {/* Effort & Integrity Metrics Strip */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 animate-rise">
          <GlassCard material="tinted" className="rounded-2xl border border-white/15 bg-[#141413]/92 p-4 text-[#F8F7F4]">
            <div className="text-xs text-[#D6D3CD]">Citizen Effort Ratio</div>
            <div className="mt-1 font-mono-code text-lg font-semibold text-[#FFFFFF] tabular-nums">
              <GlassCounter value={orgCount} /> orgs, <GlassCounter value={1} /> submission, <GlassCounter value={0} /> retellings
            </div>
          </GlassCard>
          <GlassCard tint={0.86} blur={3} className="rounded-2xl border border-black/10 border-t-2 border-t-[#15803D] p-4">
            <div className="text-xs text-[#57534E]">Ledger Integrity Status</div>
            <div className="mt-1 font-mono-code text-lg font-semibold text-[#141413] tabular-nums">
              {caseData.ledger_verification.valid
                ? `Verified (${caseData.ledger.length} blocks)`
                : `Broken at #${caseData.ledger_verification.broken_at_seq}`}
            </div>
          </GlassCard>
          <GlassCard tint={0.86} blur={3} className="rounded-2xl border border-black/10 border-t-2 border-t-[#1E3A5F] p-4">
            <div className="text-xs text-[#57534E]">Tail SHA-256 Fingerprint</div>
            <div className="mt-1 font-mono-code text-xs text-[#141413] truncate">
              {caseData.ledger_verification.tail_hash}
            </div>
          </GlassCard>
        </section>

        {/* Dispatched Outcomes */}
        <section className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#141413]">Organization Ticket Outcomes</h2>
          <div className="divide-y divide-[#E5E2DC]">
            {caseData.tickets.map((t) => (
              <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-[#141413]">{t.org_name}</div>
                  <div className="font-mono-code text-[#57534E] mt-0.5">
                    Ref: {t.external_ref || 'PENDING'} | Attached: {t.attached_evidence.length} | Withheld: {(t.withheld_evidence || []).length}
                  </div>
                </div>
                <StatusPill status={t.normalized_status} rawStatus={t.raw_status} />
              </div>
            ))}
          </div>
        </section>

        {/* Chronological Cross-Org Timeline */}
        <section className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#141413]">Chronological Audit Timeline</h2>
            <span className="text-xs text-[#57534E]">
              Hash chain proves non-alteration after logging; it does not verify factual truth.
            </span>
          </div>
          <ol className="space-y-2.5 border-l border-[#E5E2DC] pl-4 ml-1.5">
            {caseData.ledger.map((e) => (
              <li key={e.seq} className="text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-code font-semibold text-[#141413]">#{e.seq}</span>
                  <span className="font-semibold text-[#141413]">{e.event_type}</span>
                  <span className="text-[#57534E]">by {e.actor}</span>
                  <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">{e.timestamp}</span>
                </div>
                <div className="mt-0.5 font-mono-code text-[11px] text-[#57534E] truncate">
                  hash: {e.event_hash}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <LedgerDrawer
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        entries={caseData.ledger}
        verification={caseData.ledger_verification}
        onVerify={async () => {
          setBusy(true);
          try {
            const v = await api.verifyLedger(caseData.id);
            setCaseData({ ...caseData, ledger_verification: v });
          } finally {
            setBusy(false);
          }
        }}
        onTamper={async () => {
          setBusy(true);
          try {
            const r = await api.tamperLedger(caseData.id, 'tamper');
            setCaseData({ ...caseData, ledger: r.entries, ledger_verification: r.verification });
          } finally {
            setBusy(false);
          }
        }}
        onRestore={async () => {
          setBusy(true);
          try {
            const r = await api.tamperLedger(caseData.id, 'restore');
            setCaseData({ ...caseData, ledger: r.entries, ledger_verification: r.verification });
          } finally {
            setBusy(false);
          }
        }}
        busy={busy}
      />
    </>
  );
}
