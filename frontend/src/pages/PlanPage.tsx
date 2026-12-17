import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { GlassActionButton, GlassBadge, GlassButton, GlassTabs } from '@/components/liquid-glass';
import { StepProgress } from '../components/StepProgress';
import { api } from '../lib/api';
import { humanCategoryLabel, humanFieldLabel, humanIssueLabel } from '../lib/labels';
import type { CanonicalRecord, CaseDetail } from '../types';

export function PlanPage({ onCaseActive }: { onCaseActive: (id: string) => void }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [canonical, setCanonical] = useState<CanonicalRecord | null>(null);
  const [authUser, setAuthUser] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileSection, setMobileSection] = useState<'mask' | 'facts' | 'route'>('mask');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    onCaseActive(id);
    api.getCase(id).then((c) => {
      setCaseData(c);
      setCanonical(c.canonical);
      setAuthUser(c.authorizing_user);
    }).catch((err) => setError(err.message));
  }, [id, onCaseActive]);

  const handleConfirmAndRoute = async () => {
    if (!id || !canonical) return;
    setBusy(true);
    setError(null);
    try {
      const routed = await api.confirmAndPlan(id, canonical, authUser);
      setCaseData(routed);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleComposeAndProceed = async () => {
    if (!id || !canonical) return;
    setBusy(true);
    setError(null);
    try {
      let current = caseData;
      if (!current?.org_plan || current.org_plan.length === 0) {
        current = await api.confirmAndPlan(id, canonical, authUser);
      }
      await api.composeDrafts(id);
      navigate(`/cases/${id}/drafts`);
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  };

  if (!caseData || !canonical) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#57534E]">
        {error ? <div className="text-[#C23B22]">{error}</div> : 'Loading compiled case record...'}
      </main>
    );
  }

  const updateIdentifier = (key: string, val: string) => {
    const numKeys = ['amount_inr', 'amount', 'billed_amount_inr', 'requested_amount_inr'];
    const parsed = numKeys.includes(key) && !Number.isNaN(Number(val)) && val.trim() !== '' ? Number(val) : val;
    setCanonical({
      ...canonical,
      identifiers: { ...canonical.identifiers, [key]: parsed },
    });
  };

  const waves = Array.from(new Set(caseData.org_plan.map((p) => p.wave))).sort((a, b) => a - b);

  return (
    <>
      <StepProgress caseId={caseData.id} currentStep="plan" status={caseData.status} />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#D8D3C8] pb-5">
          <div>
            <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
              Step 2 of 4: Review Privacy Masking &amp; Organization Routing
            </p>
            <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
              Confirm Extracted Facts &amp; Dispatch Plan
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Verify the key details pulled from your message and see which organizations will act in order.
            </p>
          </div>
          <span className="font-mono-code text-xs text-[#57534E] border border-[#D8D3C8] bg-[#FFFFFF] px-2.5 py-1 rounded self-start sm:self-auto">
            Extractor: {caseData.ai_mode === 'cached_fixture' ? 'Offline Structured Output' : caseData.ai_mode}
          </span>
        </div>

        {/* Mobile Segmented Screen Switcher (< 768px) */}
        <div className="md:hidden">
          <GlassTabs
            aria-label="Review Sections"
            size="sm"
            value={mobileSection}
            onValueChange={setMobileSection}
            highlightClassName="bg-[#FFFFFF]"
            activeTextClassName="text-[#C23B22]"
            className="bg-[#EFECE5] w-full justify-between"
            options={[
              { value: 'mask', label: '1. PII Mask' },
              { value: 'facts', label: '2. Facts' },
              { value: 'route', label: '3. Routing' },
            ]}
          />
        </div>

        {/* Local PII Masking Preview */}
        <div className={`${mobileSection === 'mask' ? 'block animate-screen-enter' : 'hidden md:block'} surface-glass rounded-2xl border-t-2 border-t-[#141413] p-4 sm:p-5 md:animate-rise`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#141413]">Sensitive Details Masked Locally</h2>
              <p className="text-xs text-[#57534E]">These personal identifiers were stripped before the text was structured.</p>
            </div>
            <span className="font-mono-code text-xs font-medium text-[#166534] bg-[#EAF4EE] px-2.5 py-1 rounded">
              {caseData.pii_report.length} personal detail(s) protected
            </span>
          </div>
          {caseData.pii_report.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 mb-4">
              {caseData.pii_report.map((item, idx) => (
                <div key={idx} className="rounded border border-[#E6B8AF] bg-[#FDF2F0] p-3 text-xs">
                  <div className="font-semibold text-[#141413]">{humanCategoryLabel(item.field)}</div>
                  <div className="mt-1 font-mono-code text-[11px] text-[#141413]">
                    {item.redacted_source} -&gt; <span className="font-semibold text-[#C23B22]">{item.masked_token}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#57534E]">{item.rule_applied}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#57534E] mb-3">No sensitive Aadhaar, PAN, full account, or phone patterns detected in raw intake.</p>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-[#57534E] hover:text-[#141413]">
              Inspect Masked Text Sent to Extractor
            </summary>
            <pre className="mt-2 whitespace-pre-wrap rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 font-mono-code text-xs text-[#141413]">
              {caseData.masked_text}
            </pre>
          </details>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Editable Canonical Case Record */}
          <div className={`${mobileSection === 'facts' ? 'block animate-screen-enter' : 'hidden md:block'} surface-glass lg:col-span-7 rounded-2xl p-4 sm:p-5 space-y-4 md:animate-card-pop`}>
            <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
              <h2 className="text-sm font-semibold text-[#141413]">Canonical Case Record</h2>
              <span className="text-xs text-[#57534E]">Edit any field before routing</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="issue-type" className="text-xs font-medium text-[#57534E]">Issue Classification</label>
                  <span className="font-mono-code text-[10px] rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[#57534E]">
                    {caseData.field_provenance.issue_type || 'AI-derived'}
                  </span>
                </div>
                <select
                  id="issue-type"
                  value={canonical.issue_type}
                  onChange={(e) => setCanonical({ ...canonical, issue_type: e.target.value })}
                  className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] px-2.5 py-1.5 text-xs font-mono-code text-[#141413]"
                >
                  <option value="scam_transfer">{humanIssueLabel('scam_transfer')}</option>
                  <option value="upi_debited_not_credited">{humanIssueLabel('upi_debited_not_credited')}</option>
                  <option value="cashless_claim_hold">{humanIssueLabel('cashless_claim_hold')}</option>
                  <option value="damaged_parcel">{humanIssueLabel('damaged_parcel')}</option>
                  <option value="billing_dispute">{humanIssueLabel('billing_dispute')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="confirm-user" className="block text-xs font-medium text-[#57534E] mb-1">
                  Authorizing User
                </label>
                <input
                  id="confirm-user"
                  type="text"
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value)}
                  className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] px-2.5 py-1.5 text-xs text-[#141413]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="problem-summary" className="text-xs font-medium text-[#57534E]">Problem Summary</label>
                <span className="font-mono-code text-[10px] rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[#57534E]">
                  {caseData.field_provenance.problem_summary === 'ai_derived' ? 'AI-derived' : 'Confirmed'}
                </span>
              </div>
              <textarea
                id="problem-summary"
                rows={3}
                value={canonical.problem_summary}
                onChange={(e) => setCanonical({ ...canonical, problem_summary: e.target.value })}
                className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] p-2.5 text-xs text-[#141413] leading-relaxed"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="requested-outcome" className="text-xs font-medium text-[#57534E]">Requested Outcome</label>
                <span className="font-mono-code text-[10px] rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[#57534E]">
                  AI-derived
                </span>
              </div>
              <textarea
                id="requested-outcome"
                rows={2}
                value={canonical.requested_outcome}
                onChange={(e) => setCanonical({ ...canonical, requested_outcome: e.target.value })}
                className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] p-2.5 text-xs text-[#141413]"
              />
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-2">
                Extracted Identifiers (Deterministic + AI)
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {Object.entries(canonical.identifiers).map(([k, v]) => (
                  <div key={k} className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-2.5">
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor={`id-${k}`} className="text-xs font-medium text-[#141413]">
                        {humanFieldLabel(k)}
                      </label>
                      <span className="font-mono-code text-[10px] text-[#57534E]">
                        {caseData.field_provenance[`identifiers.${k}`] === 'deterministic_regex' ? 'Exact Match' : 'AI-derived'}
                      </span>
                    </div>
                    <input
                      id={`id-${k}`}
                      type="text"
                      value={String(v)}
                      onChange={(e) => updateIdentifier(k, e.target.value)}
                      className="w-full rounded border border-[#D8D3C8] bg-[#FFFFFF] px-2.5 py-1.5 font-mono-code text-xs text-[#141413] tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E2DC]">
              <GlassButton
                size="md"
                material="clear"
                disabled={busy}
                onClick={handleConfirmAndRoute}
              >
                {busy ? 'Routing...' : 'Re-Run Org Router'}
              </GlassButton>
              <span className="text-xs text-[#57534E]">
                Router reads declarative profiles from protocol/orgs/
              </span>
            </div>
          </div>

          {/* Org Plan & Dependency Graph */}
          <div className={`${mobileSection === 'route' ? 'flex animate-screen-enter' : 'hidden md:flex'} surface-glass lg:col-span-5 rounded-2xl p-4 sm:p-5 flex-col justify-between space-y-4 md:animate-slide-in-right`}>
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E2DC] pb-3">
                <h2 className="text-sm font-semibold text-[#141413]">Detected Organization Plan</h2>
                <span className="font-mono-code text-xs text-[#57534E] tabular-nums">
                  {caseData.org_plan.length} matched
                </span>
              </div>

              {caseData.org_plan.length === 0 ? (
                <div className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-4 text-xs text-[#57534E]">
                  Click <strong>Confirm &amp; Compose Drafts</strong> (or <strong>Re-Run Org Router</strong>) to evaluate active Org Profiles against your confirmed identifiers.
                </div>
              ) : (
                <div className="space-y-3">
                  {waves.map((wave) => (
                    <div key={wave} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className={`font-mono-code text-[11px] uppercase tracking-wider px-2 py-0.5 rounded ${
                          wave === 1 ? 'bg-[#141413] text-[#FFFFFF]' : wave === 2 ? 'bg-[#1E3A5F] text-[#FFFFFF]' : 'bg-[#C23B22] text-[#FFFFFF]'
                        }`}>
                          Wave {wave}: {wave === 1 ? 'Files Immediately' : 'Waits for Parent Ref'}
                        </span>
                      </div>
                      {caseData.org_plan
                        .filter((p) => p.wave === wave)
                        .map((org) => (
                          <div key={org.org_slug} className="rounded border border-[#D8D3C8] bg-[#F8F7F4] p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-[#141413]">{org.org_name}</div>
                                <div className="font-mono-code text-[11px] text-[#57534E]">{org.ticket_type}</div>
                              </div>
                              <span className="font-mono-code text-[11px] text-[#44403C] tabular-nums shrink-0">
                                SLA {org.sla.first_response_hours}h / {org.sla.resolution_hours}h
                              </span>
                            </div>
                            <ul className="mt-2 space-y-0.5 text-xs text-[#57534E]">
                              {org.match_reasons.map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                            {org.depends_on.length > 0 && (
                              <div className="mt-2 rounded border border-[#D8D3C8] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] text-[#1E3A5F]">
                                Automatically receives ticket ID from: <span className="font-mono-code font-semibold">{org.depends_on.map((d) => d.org).join(', ')}</span>
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-3 py-2 text-xs text-[#9A2B17]">
                {error}
              </div>
            )}

            <div
              className="hidden md:flex justify-end touch-pan-y"
              onTouchStart={(e) => {
                (e.currentTarget as any)._sx = e.touches[0].clientX;
              }}
              onTouchEnd={(e) => {
                const sx = (e.currentTarget as any)._sx;
                if (typeof sx === 'number' && e.changedTouches[0].clientX - sx > 36 && !busy) {
                  handleComposeAndProceed().catch(() => {});
                }
              }}
            >
              <GlassActionButton
                size="md"
                material="tinted"
                className="bg-[#C23B22] text-[#FFFFFF]"
                pendingLabel="Composing..."
                successLabel="Drafts Ready"
                errorLabel="Retry Compose"
                disabled={busy}
                onAction={handleComposeAndProceed}
              >
                Compose Per-Org Drafts
              </GlassActionButton>
            </div>
          </div>
        </div>

        {/* Mobile Persistent Action Button across all 3 Plan tabs */}
        <div
          className="md:hidden surface-glass rounded-2xl p-3.5 flex items-center justify-between gap-3 touch-pan-y"
          onTouchStart={(e) => {
            (e.currentTarget as any)._sx = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            const sx = (e.currentTarget as any)._sx;
            if (typeof sx === 'number' && e.changedTouches[0].clientX - sx > 36 && !busy) {
              handleComposeAndProceed().catch(() => {});
            }
          }}
        >
          <span className="text-[11px] text-[#57534E]">
            {caseData.org_plan.length} orgs matched
          </span>
          <GlassActionButton
            size="md"
            material="tinted"
            className="bg-[#C23B22] text-[#FFFFFF]"
            pendingLabel="Composing..."
            successLabel="Drafts Ready"
            errorLabel="Retry Compose"
            disabled={busy}
            onAction={handleComposeAndProceed}
          >
            Compose Per-Org Drafts
          </GlassActionButton>
        </div>
      </main>
    </>
  );
}
