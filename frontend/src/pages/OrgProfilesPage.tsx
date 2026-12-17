import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GlassButton } from '@/components/liquid-glass';
import { api } from '../lib/api';
import type { OrgProfileItem } from '../types';

const SAMPLE_CUSTOM_ORG = {
  slug: 'civic_water_board',
  pack_id: 'civic_open311',
  name: 'Metro Water Board (Demo)',
  domain: 'civic_utility',
  id_prefix: 'MWB',
  channels: [{ type: 'sandbox_api', priority: 1 }],
  ticket_type: 'civic.billing_dispute.v1',
  schema_definition: {
    type: 'object',
    additionalProperties: false,
    required: ['invoice_number', 'disputed_amount_inr', 'issue_note'],
    properties: {
      invoice_number: { type: 'string', minLength: 4 },
      disputed_amount_inr: { type: 'number', minimum: 1 },
      issue_note: { type: 'string', minLength: 5 },
    },
  },
  triggers: {
    identifiers: ['invoice_number'],
    issue_types: ['billing_dispute'],
  },
  required_fields: ['invoice_number', 'disputed_amount_inr', 'issue_note'],
  deferred_fields: [],
  field_mapping: {
    invoice_number: { source: 'canonical.identifiers.invoice_number' },
    disputed_amount_inr: { source: 'canonical.identifiers.amount_inr' },
    issue_note: { source: 'canonical.problem_summary' },
  },
  evidence_policy: {
    allow: ['bill_pdf', 'payment_screenshot'],
    deny: ['full_aadhaar', 'bank_statement'],
  },
  depends_on: [],
  sla: {
    first_response_hours: 24,
    resolution_hours: 72,
    escalate_to: 'municipal_commissioner',
  },
  status_map: {
    OPEN: 'submitted',
    INSPECTING: 'in_progress',
    ADJUSTED: 'resolved',
  },
};

export function OrgProfilesPage() {
  const [orgs, setOrgs] = useState<OrgProfileItem[]>([]);
  const [packs, setPacks] = useState<any[]>([]);
  const [rawJson, setRawJson] = useState(JSON.stringify(SAMPLE_CUSTOM_ORG, null, 2));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api.listOrgs();
      setOrgs(res.orgs);
      setPacks(res.external_packs);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleLoadPack = async (packId: string) => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.hotswapOrgs({ pack_name: packId });
      setStatusMsg(`Loaded external pack '${res.pack_id}' (${res.loaded_orgs.join(', ')}) with zero code changes.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRawUpload = async () => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const parsed = JSON.parse(rawJson);
      const res = await api.hotswapOrgs({ raw_profile: parsed });
      setStatusMsg(`Validated & loaded custom Org Profile '${res.loaded_orgs.join(', ')}' into live router.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
      <div className="border-b border-[#E5E2DC] pb-5">
        <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
          Horizontal Scalability: Declarative JSON Org Profiles &amp; Meta-Schema Guard
        </p>
        <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
          Org Profiles &amp; 20-Second Hot-Swap
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#57534E]">
          Load a non-fintech support pack or paste a custom JSON profile below. The Router, Schema Composer, Consent Gate, and Sandbox Consoles adapt immediately without changing orchestrator code.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded border border-[#15803D] bg-[#EAF4EE] px-4 py-2.5 text-xs text-[#166534] font-medium">
          {statusMsg}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-4 py-2.5 text-xs text-[#9A2B17]">
          {error}
        </div>
      )}

      {/* One-Click External Packs */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {packs.map((p, idx) => {
          const alreadyLoaded = p.org_slugs.every((slug: string) => orgs.some((o) => o.slug === slug));
          return (
            <div
              key={p.pack_id}
              style={{ animationDelay: `${idx * 60}ms` }}
              className="surface-glass rounded-2xl p-4 flex flex-col justify-between gap-3 animate-card-pop hover-lift"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#141413]">{p.pack_name}</h2>
                  <span className="font-mono-code text-[11px] text-[#57534E]">{p.pack_id}</span>
                </div>
                <p className="mt-1 text-xs text-[#57534E]">{p.description}</p>
                <div className="mt-2 font-mono-code text-[11px] text-[#141413]">
                  Orgs: {p.org_slugs.join(', ')}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E5E2DC]">
                <span className="text-xs text-[#57534E]">
                  {alreadyLoaded ? 'Active in Router' : 'Not loaded yet'}
                </span>
                <GlassButton
                  size="sm"
                  material="tinted"
                  disabled={busy}
                  onClick={() => handleLoadPack(p.pack_id)}
                  className="bg-[#C23B22] text-[#FFFFFF]"
                >
                  {alreadyLoaded ? 'Reload External Pack' : 'Load External Org Profile'}
                </GlassButton>
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Active Registry */}
        <section className="lg:col-span-6 rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#141413]">Active Organization Registry ({orgs.length})</h2>
          <div className="divide-y divide-[#E5E2DC]">
            {orgs.map((o) => (
              <div key={o.slug} className="py-3 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#141413]">{o.name}</span>
                    <span className="font-mono-code text-[10px] rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[#57534E]">
                      {o.is_builtin ? 'Built-in' : 'Hot-Swapped'}
                    </span>
                  </div>
                  <div className="font-mono-code text-[11px] text-[#57534E] mt-0.5">
                    {o.profile.ticket_type} | allow: [{o.profile.evidence_policy.allow.join(', ')}]
                  </div>
                </div>
                <Link
                  to={`/sandbox/${o.slug}`}
                  className="shrink-0 rounded border border-[#E5E2DC] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-medium text-[#141413]"
                >
                  Console
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Raw JSON Profile Uploader */}
        <section className="lg:col-span-6 rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#141413]">Paste or Upload Custom Org Profile JSON</h2>
            <label className="cursor-pointer rounded border border-[#E5E2DC] bg-[#F8F7F4] px-2.5 py-1 text-xs font-medium text-[#141413]">
              Load .json File
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setRawJson(await f.text());
                }}
              />
            </label>
          </div>
          <textarea
            rows={14}
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 font-mono-code text-xs text-[#141413]"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#57534E]">
              Validated against Profile Meta-Schema (external $ref and built-in overwrites blocked).
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={handleRawUpload}
              className="rounded bg-[#141413] px-4 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#2B2B29] disabled:opacity-50 shrink-0"
            >
              Validate &amp; Register
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
