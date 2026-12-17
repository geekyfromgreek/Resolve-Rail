import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Eye, Lock } from 'lucide-react';
import { Checkbox, GlassCard, GlassSlideToConfirm, GlassTabs } from '@/components/liquid-glass';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { StepProgress } from '../components/StepProgress';
import { api } from '../lib/api';
import { humanCategoryLabel, humanFieldLabel } from '../lib/labels';
import type { CaseDetail, TicketDraft } from '../types';

export function DraftsConsentPage({ onCaseActive }: { onCaseActive: (id: string) => void }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [localFields, setLocalFields] = useState<Record<string, Record<string, string>>>({});
  const [numericKeysByDraft, setNumericKeysByDraft] = useState<Record<string, Set<string>>>({});
  const [mobileOrgSlug, setMobileOrgSlug] = useState<string>('');
  const [relayPermitted, setRelayPermitted] = useState(true);
  const [rawOpenMap, setRawOpenMap] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    filename: string;
    category: string;
    blocked?: boolean;
    policyNote?: string;
  } | null>(null);

  const syncLocalStateFromCase = (c: CaseDetail) => {
    setCaseData(c);
    const nextLocal: Record<string, Record<string, string>> = {};
    const nextNumKeys: Record<string, Set<string>> = {};
    for (const d of c.drafts) {
      nextLocal[d.id] = {};
      nextNumKeys[d.id] = new Set<string>();
      for (const [k, v] of Object.entries(d.payload)) {
        nextLocal[d.id][k] = String(v ?? '');
        if (typeof v === 'number' || ['amount_inr', 'amount', 'billed_amount_inr', 'requested_amount_inr', 'settlement_amount_inr', 'order_amount_inr', 'disputed_amount_inr', 'amount_lost_inr'].includes(k)) {
          nextNumKeys[d.id].add(k);
        }
      }
    }
    setLocalFields(nextLocal);
    setNumericKeysByDraft(nextNumKeys);
  };

  useEffect(() => {
    let cancelled = false;
    if (!id) return;
    onCaseActive(id);
    api.getCase(id).then((c) => {
      if (cancelled) return;
      syncLocalStateFromCase(c);
      if (c.drafts.length > 0) setMobileOrgSlug(c.drafts[0].org_slug);
    }).catch((err) => {
      if (!cancelled) setError(err.message);
    });
    return () => {
      cancelled = true;
    };
  }, [id, onCaseActive]);

  const commitFieldEdit = async (draft: TicketDraft, key: string, rawVal: string) => {
    const isNum = numericKeysByDraft[draft.id]?.has(key);
    let parsed: unknown = rawVal;
    if (isNum) {
      const trimmed = rawVal.trim();
      if (trimmed === '') {
        parsed = '';
      } else {
        const num = Number(trimmed);
        parsed = Number.isFinite(num) ? num : rawVal;
      }
    } else if (typeof draft.payload[key] === 'boolean') {
      parsed = rawVal === 'true';
    }
    const nextPayload = { ...draft.payload, [key]: parsed };
    try {
      const updated = await api.patchDraft(draft.id, { payload: nextPayload });
      syncLocalStateFromCase(updated);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleEvidence = async (draft: TicketDraft, evId: string) => {
    const exists = draft.selected_evidence.includes(evId);
    const next = exists
      ? draft.selected_evidence.filter((x) => x !== evId)
      : [...draft.selected_evidence, evId];
    try {
      const updated = await api.patchDraft(draft.id, { selected_evidence: next });
      setCaseData(updated);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleIncluded = async (draft: TicketDraft) => {
    try {
      const updated = await api.patchDraft(draft.id, { included: !draft.included });
      setCaseData(updated);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDispatch = async () => {
    if (!caseData) return;
    setBusy(true);
    setError(null);
    try {
      await api.dispatchCase(caseData.id, caseData.authorizing_user, relayPermitted);
      navigate(`/cases/${caseData.id}/track`);
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  };

  if (!caseData) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 text-sm text-[#57534E]">
        {error ? <div className="text-[#C23B22]">{error}</div> : 'Loading ticket drafts...'}
      </main>
    );
  }

  const includedDrafts = caseData.drafts.filter((d) => d.included);
  const allIncludedValid = includedDrafts.length > 0 && includedDrafts.every((d) => d.schema_valid);
  const includedSlugs = new Set(includedDrafts.map((d) => d.org_slug));
  const missingClosure = includedDrafts.some((d) => d.depends_on.some((dep) => !includedSlugs.has(dep.org)));
  const canApprove = allIncludedValid && !missingClosure && !busy;

  const renderDraftCard = (draft: TicketDraft) => {
    const orgInfo = caseData.org_plan.find((p) => p.org_slug === draft.org_slug);
    const showRaw = Boolean(rawOpenMap[draft.id]);
    const waveTopBorder =
      draft.wave === 1 ? 'border-t-[#141413]' : draft.wave === 2 ? 'border-t-[#1E3A5F]' : 'border-t-[#C23B22]';
    const wavePillStyle =
      draft.wave === 1
        ? 'bg-[#141413] text-[#FFFFFF]'
        : draft.wave === 2
          ? 'bg-[#1E3A5F] text-[#FFFFFF]'
          : 'bg-[#C23B22] text-[#FFFFFF]';

    return (
      <div
        key={draft.id}
        className={`surface-glass rounded-2xl border-t-4 ${waveTopBorder} flex flex-col justify-between animate-card-pop transition-opacity duration-200 ${
          draft.included ? '' : 'opacity-60'
        }`}
      >
        <div className="p-4 space-y-4">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2 border-b border-[#E5E2DC] pb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#141413]">{orgInfo?.org_name || draft.org_slug}</h2>
                <span className={`font-mono-code text-[11px] rounded px-1.5 py-0.5 ${wavePillStyle}`}>
                  Wave {draft.wave}
                </span>
              </div>
              <div className="mt-1 font-mono-code text-[11px] text-[#57534E]">{draft.ticket_type}</div>
            </div>
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  draft.schema_valid ? 'bg-[#EAF4EE] text-[#166534]' : 'bg-[#FCEAE6] text-[#9A2B17]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${draft.schema_valid ? 'bg-[#15803D]' : 'bg-[#C23B22]'}`}
                  aria-hidden="true"
                />
                {draft.schema_valid ? 'Schema Valid' : 'Schema Invalid'}
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.included}
                  onChange={() => handleToggleIncluded(draft)}
                  className="accent-[#C23B22]"
                />
                <span>Include</span>
              </label>
            </div>
          </div>

          {!draft.schema_valid && draft.validation_errors.length > 0 && (
            <div className="rounded border border-[#C23B22] bg-[#FCEAE6] p-2.5 text-xs text-[#9A2B17]">
              <div className="font-semibold mb-1">Schema validation errors (dispatch blocked):</div>
              <ul className="list-disc pl-4 space-y-0.5 font-mono-code text-[11px]">
                {draft.validation_errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {draft.depends_on.length > 0 && (
            <div className="rounded border border-[#D8D3C8] bg-[#EEF2F6] px-3 py-2 text-xs text-[#1E3A5F]">
              <span className="font-semibold">Auto-Linked Reference:</span> Will receive{' '}
              <span className="font-mono-code">{draft.depends_on.map((d) => `${d.as} from ${d.org}`).join(', ')}</span> at dispatch.
            </div>
          )}

          {/* Human-Readable Disclosure Summary */}
          <div className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 text-xs text-[#44403C]">
            <span className="font-semibold text-[#141413]">Data boundary:</span>{' '}
            {draft.allowed_evidence.length} file(s) shared,{' '}
            <span className="font-semibold text-[#9A2B17]">{draft.withheld_evidence.length} blocked by policy</span>.
          </div>

          {/* Inline Editable Payload Fields */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Ticket Fields Sent to {orgInfo?.org_name?.replace(' (Demo)', '') || draft.org_slug}
              </span>
              <button
                type="button"
                onClick={() => setRawOpenMap((m) => ({ ...m, [draft.id]: !showRaw }))}
                className="font-mono-code text-[11px] text-[#57534E] underline hover:text-[#141413]"
              >
                {showRaw ? 'Form View' : 'Inspect JSON'}
              </button>
            </div>

            {showRaw ? (
              <pre className="max-h-60 overflow-auto rounded border border-[#E5E2DC] bg-[#F8F7F4] p-2.5 font-mono-code text-[11px] text-[#141413]">
                {JSON.stringify(draft.payload, null, 2)}
              </pre>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(draft.payload).map(([k, v]) => {
                  const valStr = localFields[draft.id]?.[k] ?? String(v ?? '');
                  return (
                    <div key={k}>
                      <div className="flex items-baseline justify-between gap-2 mb-0.5">
                        <label htmlFor={`${draft.id}-${k}`} className="text-xs font-medium text-[#141413]">
                          {humanFieldLabel(k)}
                        </label>
                        <span className="font-mono-code text-[10px] text-[#78716C]">{k}</span>
                      </div>
                      <input
                        id={`${draft.id}-${k}`}
                        type="text"
                        value={valStr}
                        onChange={(e) => {
                          const next = e.target.value;
                          setLocalFields((prev) => ({
                            ...prev,
                            [draft.id]: { ...(prev[draft.id] || {}), [k]: next },
                          }));
                        }}
                        onBlur={(e) => commitFieldEdit(draft, k, e.target.value)}
                        className="w-full rounded border border-[#D8D3C8] bg-[#FAF9F6] px-2.5 py-1.5 font-mono-code text-xs text-[#141413] tabular-nums focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selective Disclosure Evidence Controls */}
          <div className="space-y-2 border-t border-[#E5E2DC] pt-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
              Allowed Attachments ({draft.selected_evidence.length}/{draft.allowed_evidence.length})
            </div>
            {draft.allowed_evidence.length === 0 ? (
              <p className="text-xs text-[#57534E]">No attachments permitted by this org profile.</p>
            ) : (
              <div className="space-y-1.5">
                {draft.allowed_evidence.map((ev) => {
                  const checked = draft.selected_evidence.includes(ev.id);
                  return (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#D8D3C8] bg-[#F8F7F4] px-2.5 py-2 text-xs hover:bg-[#EFECE5] transition-colors"
                    >
                      <label className="flex flex-1 items-start gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleEvidence(draft, ev.id)}
                          className="mt-0.5 accent-[#C23B22]"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-[#141413]">{humanCategoryLabel(ev.category)}</div>
                          <div className="font-mono-code text-[11px] text-[#57534E] truncate">{ev.filename}</div>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ filename: ev.filename, category: ev.category })}
                        className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] border border-[#D8D3C8] px-2 py-0.5 text-[10px] font-semibold text-[#141413] hover:border-[#141413] transition-colors"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        View
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {draft.withheld_evidence.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A2B17]">
                  Withheld from this organization ({draft.withheld_evidence.length})
                </div>
                {draft.withheld_evidence.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        filename: ev.filename,
                        category: ev.category,
                        blocked: true,
                        policyNote: ev.withheld_reason,
                      })
                    }
                    className="w-full text-left flex items-center justify-between gap-2 rounded-lg border border-[#E6B8AF] bg-[#FDF2F0] px-2.5 py-2 text-xs text-[#57534E] hover:border-[#C23B22] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#C23B22]" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="font-mono-code text-[#141413] line-through truncate">{ev.filename}</div>
                        <div className="text-[11px] font-medium text-[#9A2B17]">{ev.withheld_reason}</div>
                      </div>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#FFFFFF]/80 border border-[#E6B8AF] px-2 py-0.5 text-[10px] font-semibold text-[#9A2B17]">
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      View
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-[#E5E2DC] bg-[#F8F7F4]/70 px-4 py-2.5 text-[11px] text-[#57534E] leading-relaxed rounded-b-2xl">
          {draft.delegation_statement}
        </div>
      </div>
    );
  };

  return (
    <>
      <StepProgress caseId={caseData.id} currentStep="drafts" status={caseData.status} />
      <main className="mx-auto max-w-7xl px-4 py-7 pb-28 sm:px-6 lg:pb-10 space-y-6">
        <div className="border-b border-[#E5E2DC] pb-5">
          <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
            Stage 4 & 5: Selective Disclosure & Consent Gate
          </p>
          <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
            Review Drafts Before Sending
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[#57534E]">
            One confirmed problem fans out into separate schema-validated payloads. Denied documents are blocked by each organization profile and never leave your boundary.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-4 py-2.5 text-xs text-[#9A2B17]">
            {error}
          </div>
        )}

        {missingClosure && (
          <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-4 py-2.5 text-xs text-[#9A2B17]">
            Dependency closure error: a selected dependent organization requires its parent Wave 1 organization to remain included.
          </div>
        )}

        {/* Mobile Segmented Organization Switcher (< 768px) */}
        <div className="md:hidden space-y-4">
          <div className="overflow-x-auto pb-1 no-scrollbar">
            <GlassTabs
              aria-label="Organization Drafts"
              size="sm"
              value={mobileOrgSlug}
              onValueChange={setMobileOrgSlug}
              highlightClassName="bg-[#FFFFFF]"
              activeTextClassName="text-[#C23B22]"
              className="bg-[#EFECE5]"
              options={caseData.drafts.map((d) => {
                const raw = (caseData.org_plan.find((p) => p.org_slug === d.org_slug)?.org_name || d.org_slug)
                  .replace(' (Demo)', '')
                  .replace('Cybercrime / NCRP Intake', 'NCRP')
                  .replace(' Bank', '')
                  .replace(' UPI', '');
                return { value: d.org_slug, label: raw };
              })}
            />
          </div>
          <div key={mobileOrgSlug} className="animate-screen-enter">
            {caseData.drafts.filter((d) => d.org_slug === mobileOrgSlug).map(renderDraftCard)}
          </div>
        </div>

        {/* Tablet (2-col) & Desktop (3-col side-by-side) Comparison */}
        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
          {caseData.drafts.map(renderDraftCard)}
        </div>

        {/* Desktop Consent Footer (Liquid Glass Card + SlideToConfirm) */}
        <GlassCard tint={0.92} blur={1} className="hidden md:flex items-center justify-between gap-6 rounded-2xl border-2 border-[#141413] p-5 text-[#141413] animate-rise">
          <div className="flex items-start gap-2.5 max-w-xl">
            <Checkbox
              size="sm"
              color="#C23B22"
              checked={relayPermitted}
              onChange={(checked) => setRelayPermitted(checked)}
              label="Allow cross-org reference & clarification relay"
              description="Permit ResolveRail to inject Wave 1 ticket reference IDs into dependent Wave 2/3 payloads and relay my unified answers to requesting organizations."
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="w-72 space-y-1">
              <GlassSlideToConfirm
                size="md"
                className="!touch-none"
                fillClassName="bg-[#C23B22] text-[#FFFFFF]"
                pendingLabel="Dispatching Waves..."
                successLabel="Dispatched"
                errorLabel="Blocked, slide to retry"
                disabled={!canApprove}
                onConfirm={handleDispatch}
              >
                {`Slide to Approve & Dispatch (${includedDrafts.length})`}
              </GlassSlideToConfirm>
              <p className="text-center font-mono-code text-[10px] text-[#57534E]">
                Slide right, press End, or tap Approve
              </p>
            </div>
            <button
              type="button"
              disabled={!canApprove}
              onClick={() => handleDispatch().catch(() => {})}
              className="rounded-full bg-[#141413] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#2B2B29] disabled:opacity-40"
            >
              Approve ({includedDrafts.length})
            </button>
          </div>
        </GlassCard>

        {/* Mobile Sticky Bottom Approval Bar */}
        <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-[#141413] bg-[#FFFFFF]/95 backdrop-blur-md text-[#141413] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:hidden">
          <div className="flex items-center justify-between gap-2.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#141413] shrink-0">
              <input
                type="checkbox"
                checked={relayPermitted}
                onChange={(e) => setRelayPermitted(e.target.checked)}
                className="accent-[#C23B22]"
              />
              <span>Relay</span>
            </label>
            <div className="flex-1 min-w-0">
              <GlassSlideToConfirm
                size="sm"
                className="!touch-none"
                fillClassName="bg-[#C23B22] text-[#FFFFFF]"
                pendingLabel="Dispatching..."
                successLabel="Dispatched"
                errorLabel="Slide to retry"
                disabled={!canApprove}
                onConfirm={handleDispatch}
              >
                {`Slide to Dispatch (${includedDrafts.length})`}
              </GlassSlideToConfirm>
            </div>
            <button
              type="button"
              disabled={!canApprove}
              onClick={() => handleDispatch().catch(() => {})}
              className="shrink-0 rounded-full bg-[#141413] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </div>
      </main>
      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </>
  );
}
