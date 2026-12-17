import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { StatusPill } from '../components/StatusPill';
import { api } from '../lib/api';

export function SecureReceiverPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<any>(null);
  const [note, setNote] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    setMessage(null);
    if (!token) return;
    api.getReceiver(token)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleRespond = async (action: string) => {
    if (!token) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await api.respondReceiver(token, action, note, question);
      setMessage(`Updated ticket status (${action}) and synced to ResolveRail hash chain.`);
      const refreshed = await api.getReceiver(token);
      setData(refreshed);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-[#C23B22]">{error}</main>;
  }
  if (!data) {
    return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-[#57534E]">Loading secure receiver ticket...</main>;
  }

  const t = data.ticket;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-6">
      <div className="border-b border-[#E5E2DC] pb-4">
        <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
          Zero-Install Secure Receiver Link (Expires {data.expires_at})
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-serif-title text-2xl font-medium text-[#141413]">
            {t.org_name}: {t.external_ref}
          </h1>
          <StatusPill status={t.normalized_status} rawStatus={t.raw_status} />
        </div>
      </div>

      {message && (
        <div className="rounded border border-[#15803D] bg-[#EAF4EE] px-4 py-2.5 text-xs text-[#166534]">
          {message}
        </div>
      )}

      <section className="rounded border border-[#E5E2DC] bg-[#FFFFFF] p-5 space-y-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-2">
            Schema-Validated Payload (Org-Scoped)
          </h2>
          <pre className="overflow-x-auto rounded border border-[#E5E2DC] bg-[#F8F7F4] p-3 font-mono-code text-xs text-[#141413]">
            {JSON.stringify(t.payload, null, 2)}
          </pre>
        </div>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] mb-2">
            Permitted Evidence ({t.attached_evidence.length})
          </h2>
          <ul className="space-y-1 text-xs">
            {t.attached_evidence.map((ev: any) => (
              <li key={ev.id} className="font-mono-code text-[#141413]">
                {ev.filename} ({ev.category})
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-[#E5E2DC] pt-4 space-y-3">
          <input
            type="text"
            placeholder="Optional response note..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Optional clarification question for citizen..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespond('acknowledge')}
              className="rounded border border-[#E5E2DC] bg-[#F8F7F4] px-3 py-2 text-xs font-medium text-[#141413]"
            >
              Acknowledge
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespond('request_info')}
              className="rounded border border-[#C23B22] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#C23B22]"
            >
              Request Info
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRespond('resolve')}
              className="rounded bg-[#141413] px-3 py-2 text-xs font-medium text-[#FFFFFF]"
            >
              Mark Resolved
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
