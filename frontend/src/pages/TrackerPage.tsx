import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, Check } from 'lucide-react';
import { GlassButton, GlassCard, GlassTabs } from '@/components/liquid-glass';
import { LedgerDrawer } from '../components/LedgerDrawer';
import { StatusPill } from '../components/StatusPill';
import { StepProgress } from '../components/StepProgress';
import { api } from '../lib/api';
import type { CaseDetail } from '../types';

function formatCountdown(isoDue: string, breached: boolean): string {
  if (breached) return '00h 00m (Breached)';
  const diffMs = new Date(isoDue).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return '00h 00m (Due)';
  const totalMin = Math.floor(diffMs / 60000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
}

export function TrackerPage({ onCaseActive }: { onCaseActive: (id: string) => void }) {
  const { id } = useParams<{ id: string }>();
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'tickets' | 'activity'>('tickets');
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
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, onCaseActive]);

  const copyRef = (ref: string) => {
    navigator.clipboard?.writeText(ref).catch(() => {});
    setCopiedRef(ref);
    window.setTimeout(() => setCopiedRef((cur) => (cur === ref ? null : cur)), 1500);
  };

  const handleAnswer = async (qId: string) => {
    const text = (answers[qId] || '').trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.answerQuestion(qId, text);
      setCaseData(updated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleFastForwardSla = async (ticketId: string) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.fastForwardSla(ticketId);
      setCaseData(updated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleApproveEscalation = async (escId: string) => {
    if (!caseData) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.approveEscalation(caseData.id, escId);
      setCaseData(updated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLedger = async () => {
    if (!caseData) return;
    setBusy(true);
    try {
      const ver = await api.verifyLedger(caseData.id);
      setCaseData({ ...caseData, ledger_verification: ver });
    } catch (err: any) {
      setError(err.message || 'Ledger verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleTamperToggle = async (action: 'tamper' | 'restore') => {
    if (!caseData) return;
    setBusy(true);
    try {
      const res = await api.tamperLedger(caseData.id, action);
      setCaseData({ ...caseData, ledger: res.entries, ledger_verification: res.verification });
    } catch (err: any) {
      setError(err.message || 'Ledger tamper action failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!caseData) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#57534E]">
        {error ? <div className="text-[#C23B22]">{error}</div> : 'Loading tracker...'}
      </main>
    );
  }

  const openQuestions = caseData.questions.filter((q) => q.status === 'open');
  const draftEscalations = caseData.escalations.filter((e) => e.status === 'draft');

  return (
    <>
      <StepProgress caseId={caseData.id} currentStep="track" status={caseData.status} />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E5E2DC] pb-5">
          <div>
            <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
              Stage 6 & 7: Live Normalized Status, Unified Relay, and SLA Monitor
            </p>
            <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
              Unified Resolution Tracker
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <GlassButton
              size="md"
              material="clear"
              onClick={() => setLedgerOpen(true)}
              className={caseData.ledger_verification.valid ? '' : 'border-[#C23B22] text-[#9A2B17]'}
            >
              {caseData.ledger_verification.valid
                ? `Verify Hash Chain (${caseData.ledger.length} events)`
                : `Tamper Alert at #${caseData.ledger_verification.broken_at_seq}`}
            </GlassButton>
            <GlassButton asChild size="md" material="tinted" className="bg-[#141413] text-[#FFFFFF]">
              <Link to={`/cases/${caseData.id}/resolved`}>
                Forensic Record &amp; PDF
              </Link>
            </GlassButton>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-4 py-2.5 text-xs text-[#9A2B17]">
            {error}
          </div>
        )}

        {/* Calm Operational Guide for Presenters & First-Time Users */}
        {openQuestions.length === 0 && draftEscalations.length === 0 && caseData.tickets.length > 0 && (
          <GlassCard tint={0.82} blur={1} className="rounded-2xl border border-black/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs animate-rise">
            <span className="text-[#44403C]">
              <strong className="text-[#141413]">Live Sandbox Loop:</strong> Open an organization console (for example{' '}
              <Link to={`/sandbox/${caseData.tickets[0].org_slug}`} className="font-semibold text-[#C23B22] underline">
                {caseData.tickets[0].org_name.replace(' (Demo)', '')}
              </Link>
              ) to simulate a status change or &quot;Request Info&quot; question, or click <strong>Fast-Forward SLA</strong> to draft an escalation.
            </span>
          </GlassCard>
        )}

        {/* Unified Needs-Info Inbox */}
        {openQuestions.length > 0 && (
          <section aria-label="Needs Info Inbox" className="rounded border border-[#C23B22] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#C23B22]">
                Unified Needs-Info Inbox ({openQuestions.length} open)
              </h2>
              <span className="text-xs text-[#57534E]">Answer once to relay back to the requesting organization</span>
            </div>
            {openQuestions.map((q) => (
              <div key={q.id} className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#141413]">{q.org_name}</span>
                  <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">{q.created_at}</span>
                </div>
                <p className="text-sm text-[#141413]">{q.prompt_text}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Type your confirmation or clarification once..."
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    className="flex-1 rounded border border-[#D8D3C8] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#141413]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAnswers((a) => ({
                        ...a,
                        [q.id]: 'Confirmed: this was an unauthorized collect request from my primary registered device.',
                      }))
                    }
                    className="rounded border border-[#D8D3C8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EFECE5]"
                  >
                    Fill Sample Reply
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAnswer(q.id)}
                    className="rounded bg-[#C23B22] px-4 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#A6311B] disabled:opacity-50"
                  >
                    Relay Answer
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* SLA Breach Escalation Drafts (Requires Explicit Approval) */}
        {draftEscalations.length > 0 && (
          <section aria-label="Escalation Drafts" className="rounded border border-[#141413] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#141413]">
                Next-Tier Escalation Draft Ready for Approval ({draftEscalations.length})
              </h2>
              <span className="text-xs text-[#57534E]">Escalations are never auto-sent</span>
            </div>
            {draftEscalations.map((esc) => (
              <div key={esc.id} className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#141413]">
                    Target Authority: {String(esc.draft_payload.escalation_authority || esc.escalate_to)}
                  </span>
                  <span className="font-mono-code text-[11px] rounded bg-[#FCEAE6] px-2 py-0.5 text-[#9A2B17]">
                    Awaiting User Approval
                  </span>
                </div>
                <p className="text-xs text-[#57534E]">{esc.reason}</p>
                <pre className="overflow-x-auto rounded border border-[#E5E2DC] bg-[#FFFFFF] p-2.5 font-mono-code text-[11px] text-[#141413]">
                  {JSON.stringify(esc.draft_payload, null, 2)}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApproveEscalation(esc.id)}
                    className="rounded bg-[#C23B22] px-4 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#A6311B] disabled:opacity-50"
                  >
                    Approve &amp; Dispatch Escalation
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Desktop Ticket Matrix Table */}
        <div className="surface-glass hidden md:block rounded-2xl table-container overflow-hidden animate-rise-delay-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#141413] text-[11px] font-semibold uppercase tracking-wider text-[#F8F7F4]">
                <th className="py-3 px-4">Organization</th>
                <th className="py-3 px-4">External Ref &amp; Injected Parent Refs</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">First Response SLA</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E2DC] text-xs">
              {caseData.tickets.map((t) => {
                const injectedKeys = Object.entries(t.payload).filter(([k]) => k.endsWith('_ref'));
                return (
                  <tr key={t.id} className="align-top">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#141413]">{t.org_name}</div>
                      <div className="font-mono-code text-[11px] text-[#57534E] mt-0.5">
                        Channel: {t.channel_type} | Evidence: {t.attached_evidence.length} files
                      </div>
                    </td>
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-code font-semibold text-[#141413]">
                          {t.external_ref || 'PENDING'}
                        </span>
                        {t.external_ref && (
                          <button
                            type="button"
                            onClick={() => copyRef(t.external_ref!)}
                            aria-label={`Copy reference ${t.external_ref}`}
                            className="text-[#57534E] hover:text-[#141413] p-1"
                          >
                            {copiedRef === t.external_ref ? (
                              <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                      {injectedKeys.map(([k, v]) => (
                        <div key={k} className="font-mono-code text-[11px] text-[#1E3A5F]">
                          {k}: {String(v)}
                        </div>
                      ))}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusPill status={t.normalized_status} rawStatus={t.raw_status} />
                      <div className="mt-1 font-mono-code text-[10px] text-[#57534E]">{t.raw_status}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono-code tabular-nums">
                      <span className={t.sla_breached ? 'text-[#C23B22] font-semibold' : 'text-[#141413]'}>
                        {formatCountdown(t.first_response_due, t.sla_breached)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busy || t.sla_breached}
                        onClick={() => handleFastForwardSla(t.id)}
                        className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F2EFE9] disabled:opacity-50"
                      >
                        {t.sla_breached ? 'SLA Breached' : 'Fast-Forward SLA'}
                      </button>
                      <Link
                        to={`/sandbox/${t.org_slug}`}
                        className="inline-block rounded border border-[#E5E2DC] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F2EFE9]"
                      >
                        Open Console
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Segmented Screen Switcher + Stacked Ticket Cards / Activity Feed */}
        <section className="md:hidden space-y-3">
          <GlassTabs
            aria-label="Tracker Sections"
            size="sm"
            value={mobileTab}
            onValueChange={setMobileTab}
            highlightClassName="bg-[#FFFFFF]"
            activeTextClassName="text-[#C23B22]"
            className="bg-[#EFECE5] w-full justify-between"
            options={[
              { value: 'tickets', label: `Tickets (${caseData.tickets.length})` },
              { value: 'activity', label: `Activity (${caseData.ledger.length})` },
            ]}
          />

          {mobileTab === 'tickets' ? (
            <div className="space-y-3 animate-screen-enter">
              {caseData.tickets.map((t, idx) => {
                const injectedKeys = Object.entries(t.payload).filter(([k]) => k.endsWith('_ref'));
                return (
                  <div
                    key={t.id}
                    style={{ animationDelay: `${idx * 55}ms` }}
                    className="surface-glass rounded-2xl p-4 space-y-2.5 animate-card-pop"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#141413]">{t.org_name}</div>
                        <div className="font-mono-code text-xs text-[#141413] mt-0.5">{t.external_ref || 'PENDING'}</div>
                      </div>
                      <StatusPill status={t.normalized_status} rawStatus={t.raw_status} />
                    </div>
                    {injectedKeys.map(([k, v]) => (
                      <div key={k} className="font-mono-code text-[11px] text-[#1E3A5F]">
                        {k}: {String(v)}
                      </div>
                    ))}
                    <div className="flex items-center justify-between text-xs border-t border-[#E5E2DC] pt-2">
                      <span className="text-[#57534E]">SLA Countdown:</span>
                      <span className={`font-mono-code tabular-nums ${t.sla_breached ? 'text-[#C23B22] font-semibold' : 'text-[#141413]'}`}>
                        {formatCountdown(t.first_response_due, t.sla_breached)}
                      </span>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <GlassButton
                        size="sm"
                        material="clear"
                        disabled={busy || t.sla_breached}
                        onClick={() => handleFastForwardSla(t.id)}
                        className="flex-1"
                      >
                        {t.sla_breached ? 'SLA Breached' : 'Fast-Forward SLA'}
                      </GlassButton>
                      <GlassButton asChild size="sm" material="tinted" className="flex-1 bg-[#141413] text-[#FFFFFF]">
                        <Link to={`/sandbox/${t.org_slug}`}>
                          Open Console
                        </Link>
                      </GlassButton>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5 animate-screen-enter">
              {caseData.ledger.map((ev, idx) => (
                <div
                  key={ev.seq}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className="surface-glass rounded-2xl p-3.5 text-xs space-y-1 animate-card-pop"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#141413]">{ev.event_type}</span>
                    <span className="font-mono-code text-[10px] text-[#57534E]">#{ev.seq}</span>
                  </div>
                  <div className="font-mono-code text-[11px] text-[#57534E] truncate">
                    Hash: {ev.event_hash.slice(0, 20)}...
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bottom Integrity Disclaimer Strip */}
        <section className="rounded border border-[#E5E2DC] bg-[#FFFFFF] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="text-[#57534E]">
            Hash chain proves non-alteration after logging; it does not verify factual truth.
          </span>
          <span className="font-mono-code text-[11px] text-[#141413] truncate">
            Tail: {caseData.ledger_verification.tail_hash.slice(0, 24)}...
          </span>
        </section>
      </main>

      <LedgerDrawer
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        entries={caseData.ledger}
        verification={caseData.ledger_verification}
        onVerify={handleVerifyLedger}
        onTamper={() => handleTamperToggle('tamper')}
        onRestore={() => handleTamperToggle('restore')}
        busy={busy}
      />
    </>
  );
}
