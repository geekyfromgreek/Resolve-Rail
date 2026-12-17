import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { OutboundLogItem } from '../types';

export function OutboundLogPage() {
  const [logs, setLogs] = useState<OutboundLogItem[]>([]);
  const [selected, setSelected] = useState<OutboundLogItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.listOutbound().then((res) => {
      if (cancelled) return;
      setLogs(res.logs);
      if (res.logs.length > 0) setSelected(res.logs[0]);
    }).catch((err: any) => {
      if (!cancelled) setError(err.message || 'Failed to load outbound logs.');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 space-y-6">
      <div className="border-b border-[#E5E2DC] pb-5">
        <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
          Adapter Telemetry: Mock SMTP Inbox, Org-Scoped PDFs, and Receiver Links
        </p>
        <h1 className="font-serif-title mt-1 text-2xl sm:text-3xl font-medium text-[#141413]">
          Outbound Mail &amp; Webhook Log
        </h1>
      </div>

      {error && (
        <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-4 py-2.5 text-xs text-[#9A2B17]">
          {error}
        </div>
      )}

      {logs.length === 0 ? (
        <div className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-6 text-sm text-[#57534E]">
          No outbound email, webhook, escalation, or secure link dispatches recorded yet. Dispatch a case from User View to populate this log.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded border border-[#E5E2DC] bg-[#FFFFFF] divide-y divide-[#E5E2DC] max-h-[680px] overflow-y-auto">
            {logs.map((log) => {
              const active = selected?.id === log.id;
              return (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => setSelected(log)}
                  className={`w-full text-left p-3.5 transition-subtle ${
                    active ? 'bg-[#F8F7F4]' : 'bg-[#FFFFFF] hover:bg-[#F8F7F4]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-[11px] uppercase rounded border border-[#E5E2DC] bg-[#FFFFFF] px-1.5 py-0.5 text-[#141413]">
                      {log.channel_type}
                    </span>
                    <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">{log.created_at}</span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#141413]">{log.subject}</div>
                  <div className="mt-0.5 font-mono-code text-[11px] text-[#57534E] truncate">
                    To: {log.recipient}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded border border-[#E5E2DC] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
            {selected && (
              <>
                <div className="border-b border-[#E5E2DC] pb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413]">{selected.subject}</h2>
                    <div className="mt-1 font-mono-code text-xs text-[#57534E]">
                      Recipient: {selected.recipient} | Org: {selected.org_slug}
                    </div>
                  </div>
                  {selected.receiver_token && (
                    <Link
                      to={`/receiver/${selected.receiver_token}`}
                      className="rounded bg-[#C23B22] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#A6311B]"
                    >
                      Open Secure Receiver Link
                    </Link>
                  )}
                </div>

                {selected.pdf_path && (
                  <div className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 font-mono-code text-xs text-[#141413]">
                    Attached Org-Scoped PDF: {selected.pdf_path.split('/').pop()}
                  </div>
                )}

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-1.5">
                    Structured Payload (JSON)
                  </div>
                  <pre className="max-h-64 overflow-auto rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 font-mono-code text-xs text-[#141413]">
                    {selected.body_json}
                  </pre>
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-1.5">
                    Safe Email / Message Summary
                  </div>
                  <div className="rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 text-xs text-[#141413] space-y-1.5">
                    <div><span className="font-semibold">Channel:</span> {selected.channel_type}</div>
                    <div><span className="font-semibold">Subject:</span> {selected.subject}</div>
                    <div><span className="font-semibold">Recipient:</span> {selected.recipient}</div>
                    {selected.receiver_token && (
                      <div className="font-mono-code text-[11px] text-[#1E3A5F]">
                        Expires: {selected.token_expires_at}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
