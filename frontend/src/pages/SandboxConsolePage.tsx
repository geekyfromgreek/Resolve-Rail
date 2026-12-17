import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GlassButton, GlassCard } from '@/components/liquid-glass';
import { StatusPill } from '../components/StatusPill';
import { api } from '../lib/api';
import { humanCategoryLabel, humanFieldLabel } from '../lib/labels';

export function SandboxConsolePage({ activeCaseId }: { activeCaseId?: string }) {
  const { org } = useParams<{ org: string }>();
  const [data, setData] = useState<{ org: any; tickets: any[]; questions: any[] } | null>(null);
  const [questionText, setQuestionText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!org) return;
    setError(null);
    try {
      const res = await api.getSandboxConsole(org);
      setData(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [org]);

  const handleAction = async (caseId: string, action: string) => {
    if (!org) return;
    setBusy(true);
    setError(null);
    try {
      await api.sandboxAction(
        org,
        caseId,
        action,
        `Updated from ${data?.org?.name} Sandbox Console`,
        questionText[caseId] || '',
      );
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-[#C23B22]">
        {error}
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-[#57534E]">
        Loading sandbox console...
      </main>
    );
  }

  const orgAccent =
    org === 'payeasy'
      ? 'border-t-[#1E3A5F]'
      : org === 'cyber_intake'
        ? 'border-t-[#C23B22]'
        : 'border-t-[#141413]';

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
      <GlassCard tint={0.88} blur={3} className={`rounded-2xl border border-black/10 border-t-4 ${orgAccent} p-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between animate-rise`}>
        <div>
          <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#C23B22]">
            {data.org.sandbox_label}
          </p>
          <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
            {data.org.name}
          </h1>
          <p className="mt-1 text-xs text-[#57534E]">
            This organization portal sees only fields permitted by its Org Profile. Blocked items ({data.org.evidence_policy.deny.map(humanCategoryLabel).join(', ')}) never reach this server.
          </p>
        </div>
        {activeCaseId && (
          <GlassButton asChild size="md" material="tinted" className="bg-[#141413] text-[#FFFFFF] self-start sm:self-auto">
            <Link to={`/cases/${activeCaseId}/track`}>
              Back to User Tracker
            </Link>
          </GlassButton>
        )}
      </GlassCard>

      {data.tickets.length === 0 ? (
        <div className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-6 text-sm text-[#57534E]">
          No tickets dispatched to {data.org.name} yet. Submit and approve a matching case in User View first.
        </div>
      ) : (
        <div className="space-y-4">
          {data.tickets.map((t) => {
            const relatedQuestions = data.questions.filter((q) => q.ticket_id === t.id);
            return (
              <article key={t.id} className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E2DC] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-code text-base font-semibold text-[#141413]">
                        {t.external_ref}
                      </span>
                      <StatusPill status={t.normalized_status} rawStatus={t.raw_status} />
                    </div>
                    <div className="mt-1 font-mono-code text-[11px] text-[#57534E]">
                      Case: {t.case_id} | Raw Status: {t.raw_status}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(t.case_id, 'acknowledge')}
                      className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9]"
                    >
                      Acknowledge
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(t.case_id, 'in_progress')}
                      className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9]"
                    >
                      In Progress
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(t.case_id, 'resolve')}
                      className="rounded bg-[#141413] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#2B2B29]"
                    >
                      Resolve
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-2">
                      Received Ticket Fields (Schema-Validated)
                    </div>
                    <dl className="divide-y divide-[#E5E2DC] rounded border border-[#E5E2DC] bg-[#F8F7F4] text-xs">
                      {Object.entries(t.payload).map(([k, v]) => (
                        <div key={k} className="px-3 py-2 flex items-baseline justify-between gap-3">
                          <dt className="text-[#57534E]">{humanFieldLabel(k)}</dt>
                          <dd className="font-mono-code font-medium text-[#141413] text-right">{String(v)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-2">
                      Permitted Evidence Received ({t.attached_evidence.length})
                    </div>
                    <ul className="space-y-1.5">
                      {t.attached_evidence.map((ev: any) => (
                        <li key={ev.id} className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 text-xs">
                          <div className="font-medium text-[#141413]">{humanCategoryLabel(ev.category)}</div>
                          <div className="font-mono-code text-[11px] text-[#57534E]">{ev.filename}</div>
                        </li>
                      ))}
                      {t.attached_evidence.length === 0 && (
                        <li className="text-xs text-[#57534E]">No attachments attached.</li>
                      )}
                    </ul>
                  </div>
                </div>

                {/* Simulate Request Info back to Citizen */}
                <div className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Ask citizen a clarification question (syncs to User View Inbox)..."
                    value={questionText[t.case_id] || ''}
                    onChange={(e) => setQuestionText((q) => ({ ...q, [t.case_id]: e.target.value }))}
                    className="flex-1 rounded border border-[#E5E2DC] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#141413]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction(t.case_id, 'request_info')}
                    className="rounded border border-[#C23B22] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#C23B22] hover:bg-[#FCEAE6]"
                  >
                    Request Info
                  </button>
                </div>

                {relatedQuestions.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#E5E2DC] pt-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                      Clarification Thread
                    </div>
                    {relatedQuestions.map((q) => (
                      <div key={q.id} className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-2.5 text-xs">
                        <div className="text-[#141413]">Q: {q.prompt_text}</div>
                        <div className="mt-1 text-[#15803D] font-medium">
                          {q.answer_text ? `Citizen Reply: ${q.answer_text}` : 'Awaiting citizen reply...'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
