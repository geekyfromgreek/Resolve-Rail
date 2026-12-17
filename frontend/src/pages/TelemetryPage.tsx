import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { TelemetryResponse } from '../types';

export function TelemetryPage() {
  const [data, setData] = useState<TelemetryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.getTelemetry()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Failed to load telemetry.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#C23B22]">{error}</main>;
  }
  if (!data) {
    return <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#57534E]">Loading DPDP telemetry...</main>;
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E5E2DC] pb-5">
        <div>
          <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
            B2B2C Intelligence Layer: Zero Personal Data Exposed
          </p>
          <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
            DPDP-Safe Aggregated SLA Telemetry
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[#57534E]">
            {data.privacy_guarantee}
          </p>
        </div>
        <span className="font-mono-code text-xs rounded border border-[#15803D] bg-[#EAF4EE] px-3 py-1 text-[#166534] self-start sm:self-auto">
          PII Exposed: {String(data.pii_exposed)} | k &gt;= {data.k_threshold}
        </span>
      </div>

      {/* Desktop Table */}
      <section className="hidden md:block rounded border border-[#E5E2DC] bg-[#FFFFFF] table-container">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E5E2DC] bg-[#F8F7F4] text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
              <th className="py-3 px-4">Organization Category</th>
              <th className="py-3 px-4">Cluster</th>
              <th className="py-3 px-4 text-right">Cases (k)</th>
              <th className="py-3 px-4 text-right">Avg 1st Response</th>
              <th className="py-3 px-4 text-right">Avg Resolution</th>
              <th className="py-3 px-4 text-right">SLA Breach Rate</th>
              <th className="py-3 px-4">Top Friction Bottleneck</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E2DC] text-xs">
            {data.buckets.map((b) => (
              <tr key={b.bucket_id} className={b.suppressed ? 'bg-[#FAF9F7] text-[#57534E]' : ''}>
                <td className="py-3.5 px-4 font-semibold text-[#141413]">{b.org_category}</td>
                <td className="py-3.5 px-4 text-[#57534E]">{b.region_cluster}</td>
                <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">{b.case_count}</td>
                <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                  {b.suppressed ? 'Withheld' : `${b.avg_first_response_hours}h`}
                </td>
                <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                  {b.suppressed ? 'Withheld' : `${b.avg_resolution_hours}h`}
                </td>
                <td className="py-3.5 px-4 text-right font-mono-code tabular-nums">
                  {b.suppressed ? 'Withheld' : `${b.sla_breach_rate_pct}%`}
                </td>
                <td className="py-3.5 px-4">
                  {b.suppressed ? (
                    <span className="font-mono-code text-[11px] text-[#9A2B17]">{b.suppression_note}</span>
                  ) : (
                    b.top_friction_driver
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Mobile Cards */}
      <section className="md:hidden space-y-3">
        {data.buckets.map((b) => (
          <div key={b.bucket_id} className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#141413]">{b.org_category}</span>
              <span className="font-mono-code tabular-nums text-[#57534E]">k={b.case_count}</span>
            </div>
            {b.suppressed ? (
              <div className="font-mono-code text-[11px] text-[#9A2B17]">{b.suppression_note}</div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 font-mono-code tabular-nums border-t border-[#E5E2DC] pt-2">
                  <div>
                    <div className="text-[10px] text-[#57534E]">1st Resp</div>
                    <div>{b.avg_first_response_hours}h</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#57534E]">Resolve</div>
                    <div>{b.avg_resolution_hours}h</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#57534E]">Breach</div>
                    <div>{b.sla_breach_rate_pct}%</div>
                  </div>
                </div>
                <div className="text-[#57534E] pt-1">{b.top_friction_driver}</div>
              </>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
