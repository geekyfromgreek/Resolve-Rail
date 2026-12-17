import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Building2, Radio, ShieldCheck } from 'lucide-react';
import { GlassButton, GlassCard, GlassTabs } from '@/components/liquid-glass';
import { api } from '../lib/api';
import type { OrgProfileItem, OutboundLogItem } from '../types';

export function OrgHubPage({ activeCaseId }: { activeCaseId?: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'relay' ? 'relay' : 'consoles';
  const [tab, setTab] = useState<'consoles' | 'relay'>(initialTab);
  const [orgs, setOrgs] = useState<OrgProfileItem[]>([]);
  const [logs, setLogs] = useState<OutboundLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.listOrgs().catch(() => ({ orgs: [] })),
      api.listOutbound().catch(() => ({ logs: [] })),
    ]).then(([orgRes, logRes]) => {
      setOrgs(orgRes.orgs || []);
      setLogs(logRes.logs || []);
      setLoading(false);
    });
  }, []);

  const activeOrgs = orgs.filter((o) => o.active);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E5E2DC] pb-4 animate-rise">
        <div>
          <span className="inline-block rounded bg-[#141413] px-2 py-0.5 font-mono-code text-[10px] font-medium uppercase tracking-wider text-[#F8F7F4]">
            Workspace Directory
          </span>
          <h1 className="font-serif-title mt-2 text-2xl sm:text-3xl font-medium text-[#141413]">
            Organization Consoles &amp; Relay
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#57534E]">
            Switch into any receiving organization desk to inspect masked packets, request info, or review webhook deliveries.
          </p>
        </div>

        <GlassTabs
          aria-label="Org Hub Category"
          size="md"
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            setSearchParams(v === 'relay' ? { tab: 'relay' } : {});
          }}
          highlightClassName="bg-[#FFFFFF]"
          activeTextClassName="text-[#C23B22]"
          className="bg-[#EFECE5]"
          options={[
            { value: 'consoles', label: `Consoles (${activeOrgs.length})` },
            { value: 'relay', label: `Relay (${logs.length})` },
          ]}
        />
      </div>

      {!activeCaseId && (
        <GlassCard tint={0.9} blur={1} className="rounded-2xl border border-black/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-card-pop">
          <div className="text-xs text-[#44403C]">
            <strong className="text-[#141413]">No active case dispatched yet.</strong> Run any 1-tap demo from Intake to see live reference passing across consoles.
          </div>
          <GlassButton asChild size="sm" material="tinted" className="bg-[#C23B22] text-[#FFFFFF] shrink-0">
            <Link to="/">Start Demo Case</Link>
          </GlassButton>
        </GlassCard>
      )}

      {tab === 'consoles' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {loading ? (
            <p className="text-xs text-[#57534E]">Loading organization consoles...</p>
          ) : (
            activeOrgs.map((org, idx) => {
              const adapterType = String(org.profile?.delivery_channel || org.profile?.adapter || 'sandbox').toUpperCase();
              const schemaId = String(org.profile?.schema_id || org.schema?.$id || org.slug);
              const slaHours = Number(org.profile?.sla_hours ?? 24);
              return (
              <Link
                key={org.slug}
                to={`/sandbox/${org.slug}`}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="surface-glass rounded-2xl p-4 flex flex-col justify-between gap-3 hover-lift press-scale animate-card-pop no-underline text-left"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F8F7F4] border border-[#E5E2DC] text-[#141413]">
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <span className="font-mono-code text-[10px] rounded-full bg-[#EFECE5] px-2 py-0.5 font-semibold text-[#141413]">
                      {adapterType}
                    </span>
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413]">{org.name}</h2>
                    <p className="font-mono-code text-[11px] text-[#57534E] mt-0.5 truncate">{schemaId}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#E5E2DC] pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    SLA {slaHours}h
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#C23B22]">
                    Open Desk
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3 animate-screen-enter">
          <div className="surface-glass rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <Radio className="h-4 w-4 text-[#C23B22]" aria-hidden="true" />
              <span className="font-medium text-[#141413]">
                {logs.length} simulated webhook &amp; signed PDF relay event(s) logged
              </span>
            </div>
            <GlassButton asChild size="sm" material="clear">
              <Link to="/logs/outbound">Full Log</Link>
            </GlassButton>
          </div>

          {logs.length === 0 ? (
            <div className="surface-glass-subtle rounded-2xl p-6 text-center text-xs text-[#57534E]">
              Dispatch a case from the Consent Gate to inspect outbound API, SMTP, and Secure Link payloads.
            </div>
          ) : (
            <div className="space-y-2.5">
              {logs.slice(0, 8).map((l, idx) => (
                <div
                  key={l.id || idx}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className="surface-glass rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs animate-card-pop"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#141413] truncate">{l.org_slug} · {l.channel_type}</div>
                    <div className="font-mono-code text-[11px] text-[#57534E] truncate">{l.recipient} · {l.subject}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#E8F5EC] px-2.5 py-0.5 font-mono-code text-[10px] font-semibold text-[#15803D]">
                    SENT
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
