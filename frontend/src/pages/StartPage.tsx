import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Paperclip, X } from 'lucide-react';
import { api } from '../lib/api';
import { humanCategoryLabel } from '../lib/labels';
import type { ScenarioFixture } from '../types';

export function StartPage({ onCaseActive }: { onCaseActive: (id: string) => void }) {
  const navigate = useNavigate();
  const [scenarios, setScenarios] = useState<ScenarioFixture[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('hero_upi_scam');
  const [language, setLanguage] = useState<'en' | 'mr' | 'hi'>('en');
  const [authorizingUser, setAuthorizingUser] = useState('Aarav Deshmukh');
  const [rawText, setRawText] = useState('');
  const [packId, setPackId] = useState('fintech_upi');
  const [sampleAttachments, setSampleAttachments] = useState<ScenarioFixture['sample_attachments']>([]);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useCachedAi, setUseCachedAi] = useState(true);

  useEffect(() => {
    api.listScenarios().then((res) => {
      setScenarios(res.scenarios);
      setUseCachedAi(res.use_cached_ai);
      const hero = res.scenarios.find((s) => s.id === 'hero_upi_scam') || res.scenarios[0];
      if (hero) {
        setSelectedScenarioId(hero.id);
        setRawText(hero.texts.en);
        setAuthorizingUser(hero.authorizing_user);
        setPackId(hero.pack_id);
        setSampleAttachments(hero.sample_attachments);
      }
    }).catch((err) => setError(err.message));
  }, []);

  const applyScenario = async (sc: ScenarioFixture, lang: 'en' | 'mr' | 'hi' = language) => {
    setError(null);
    setSelectedScenarioId(sc.id);
    setLanguage(lang);
    setAuthorizingUser(sc.authorizing_user);
    setPackId(sc.pack_id);
    setRawText(sc.texts[lang] || sc.texts.en);
    setSampleAttachments(sc.sample_attachments);
    setUploadedFiles([]);
    if (sc.pack_id === 'parcel_courier') {
      try {
        await api.hotswapOrgs({ pack_name: 'parcel_courier_pack' });
      } catch (err: any) {
        setError(err.message || 'Failed to load parcel courier external pack.');
      }
    }
  };

  const handleLanguageSwitch = (nextLang: 'en' | 'mr' | 'hi') => {
    setLanguage(nextLang);
    const activeSc = scenarios.find((s) => s.id === selectedScenarioId);
    if (activeSc && activeSc.texts[nextLang]) {
      setRawText(activeSc.texts[nextLang]);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) setUploadedFiles((prev) => [...prev, ...dropped]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim()) {
      setError('Enter a dispute description or select a scenario first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createCase({
        raw_text: rawText,
        language,
        authorizing_user: authorizingUser.trim() || 'Demo Citizen',
        scenario_id: selectedScenarioId,
        pack_id: packId,
        sample_attachments: sampleAttachments,
        files: uploadedFiles,
      });
      onCaseActive(created.id);
      navigate(`/cases/${created.id}/plan`);
    } catch (err: any) {
      setError(err.message || 'Failed to compile case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-7 space-y-5 border-b border-[#D8D3C8] pb-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-block bg-[#141413] text-[#F8F7F4] font-mono-code text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-sm">
                Step 1 of 4
              </span>
              <span className="font-mono-code text-[11px] uppercase tracking-wider text-[#57534E]">
                Citizen Intake &amp; Local Privacy Boundary
              </span>
            </div>
            <h1 className="font-serif-title mt-3 text-4xl sm:text-5xl font-medium tracking-tight text-[#141413]">
              Tell it once.
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm sm:text-base text-[#44403C] leading-relaxed">
              Explain what happened in your own words. ResolveRail masks sensitive IDs locally, prepares a tailored ticket for each organization, and asks for your approval before anything is sent.
            </p>
          </div>
          <div className="lg:col-span-4 rounded-md border border-[#141413] bg-[#141413] p-4 text-[#F8F7F4]">
            <div className="flex items-center justify-between border-b border-[#2F2E2A] pb-2">
              <span className="font-mono-code text-[11px] uppercase tracking-wider text-[#D6D3CD]">
                System Mode
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#FFFFFF]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C23B22]" aria-hidden="true" />
                {useCachedAi ? 'Offline Ready' : 'Live LLM'}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-code text-[11px] tabular-nums">
              <div>
                <div className="text-[#A8A29E]">Privacy</div>
                <div className="font-semibold text-[#FFFFFF]">Local Mask</div>
              </div>
              <div>
                <div className="text-[#A8A29E]">Sharing</div>
                <div className="font-semibold text-[#FFFFFF]">Need-to-Know</div>
              </div>
              <div>
                <div className="text-[#A8A29E]">Audit</div>
                <div className="font-semibold text-[#FFFFFF]">SHA-256</div>
              </div>
            </div>
          </div>
        </div>

        {/* Plain-English 3-Step Flow Bar */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 rounded-md border border-[#D8D3C8] bg-[#FFFFFF] p-3 text-xs">
          <div className="flex items-baseline gap-2 sm:border-r sm:border-[#E5E2DC] sm:pr-3">
            <span className="font-mono-code font-semibold text-[#C23B22]">01</span>
            <span className="text-[#44403C]"><strong className="text-[#141413]">Describe once:</strong> Aadhaar, PAN, and account numbers are masked on your device.</span>
          </div>
          <div className="flex items-baseline gap-2 sm:border-r sm:border-[#E5E2DC] sm:px-3">
            <span className="font-mono-code font-semibold text-[#1E3A5F]">02</span>
            <span className="text-[#44403C]"><strong className="text-[#141413]">Review per org:</strong> See exactly which fields and files each organization receives.</span>
          </div>
          <div className="flex items-baseline gap-2 sm:pl-3">
            <span className="font-mono-code font-semibold text-[#141413]">03</span>
            <span className="text-[#44403C]"><strong className="text-[#141413]">Approve &amp; track:</strong> Ticket references pass automatically between organizations.</span>
          </div>
        </div>
      </div>

      {/* Scenario Loader Strip */}
      <section aria-label="Demo Scenarios" className="mb-6">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
            Choose a Sample Dispute (or Write Your Own Below)
          </span>
          <span className="text-xs text-[#57534E]">Click any card to prefill text and sample evidence</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {scenarios.map((sc) => {
            const active = selectedScenarioId === sc.id;
            const orgCountBadge = sc.pack_id === 'parcel_courier' ? '2 Orgs' : '3 Orgs';
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => applyScenario(sc)}
                className={`text-left rounded-md border p-4 transition-subtle ${
                  active
                    ? 'border-[#C23B22] border-l-4 border-l-[#C23B22] bg-[#FFFFFF]'
                    : 'border-[#D8D3C8] bg-[#FFFFFF] hover:border-[#141413]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${active ? 'text-[#C23B22]' : 'text-[#141413]'}`}>{sc.title}</span>
                  <span className="font-mono-code text-[10px] rounded bg-[#EFECE5] px-1.5 py-0.5 text-[#44403C] shrink-0">
                    {orgCountBadge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#57534E] leading-snug">{sc.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      <form onSubmit={handleSubmit} className="rounded border border-[#D8D3C8] border-t-2 border-t-[#141413] bg-[#FFFFFF] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E5E2DC] pb-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#141413]">Input Language:</span>
            <div className="inline-flex rounded border border-[#D8D3C8] bg-[#EFECE5] p-0.5" role="group" aria-label="Input language">
              {(['en', 'mr', 'hi'] as const).map((code) => {
                const label = code === 'en' ? 'English' : code === 'mr' ? 'Marathi' : 'Hindi';
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleLanguageSwitch(code)}
                    className={`px-3 py-1 text-xs font-medium rounded-sm transition-subtle ${
                      language === code
                        ? 'bg-[#141413] text-[#FFFFFF]'
                        : 'text-[#44403C] hover:text-[#141413]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="auth-user" className="text-xs font-semibold text-[#141413] whitespace-nowrap">
              Authorizing User:
            </label>
            <input
              id="auth-user"
              type="text"
              value={authorizingUser}
              onChange={(e) => setAuthorizingUser(e.target.value)}
              className="w-full sm:w-48 rounded border border-[#D8D3C8] bg-[#F8F7F4] px-2.5 py-1.5 text-xs font-medium text-[#141413] focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="raw-intake" className="block text-xs font-semibold uppercase tracking-wider text-[#141413] mb-2">
            Dispute Narrative &amp; Identifiers
          </label>
          <textarea
            id="raw-intake"
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Describe what happened, including amounts, UPI transaction IDs, RRNs, account last 4 digits, or claim IDs..."
            className="w-full rounded border border-[#D8D3C8] bg-[#FAF9F6] p-3.5 text-sm text-[#141413] leading-relaxed focus:border-[#141413] focus:bg-[#FFFFFF] focus:outline-none"
          />
          <p className="mt-1.5 text-xs text-[#57534E]">
            Aadhaar numbers, PANs, full bank account numbers, and mobile numbers in this text will be masked locally before extraction.
          </p>
        </div>

        {/* Genuine File Drop Input Zone */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Evidence Files ({sampleAttachments.length + uploadedFiles.length} attached)
            </span>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`rounded border border-dashed p-4 transition-subtle ${
              dragActive ? 'border-[#C23B22] bg-[#FCEAE6]/30' : 'border-[#C7C1B5] bg-[#F5F2EB]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-[#44403C]">
                Drop screenshots, bank statements, or claim PDFs here. Each organization receives only items permitted by its policy.
              </div>
              <label className="touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#EFECE5] shrink-0">
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Attach Files</span>
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const list = Array.from(e.target.files || []);
                    if (list.length > 0) setUploadedFiles((prev) => [...prev, ...list]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {(sampleAttachments.length > 0 || uploadedFiles.length > 0) && (
              <ul className="mt-3 space-y-1.5 border-t border-[#D8D3C8] pt-3">
                {sampleAttachments.map((att, i) => (
                  <li key={`${att.filename}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono-code font-medium text-[#141413] truncate">{att.filename}</span>
                      <span className="rounded bg-[#FFFFFF] border border-[#D8D3C8] px-2 py-0.5 text-[11px] font-medium text-[#44403C]">
                        {humanCategoryLabel(att.category)}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${att.filename}`}
                      onClick={() => setSampleAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#57534E] hover:text-[#C23B22] p-1"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
                {uploadedFiles.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-code font-medium text-[#141413] truncate">{f.name}</span>
                      <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">
                        {(f.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setUploadedFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#57534E] hover:text-[#C23B22] p-1"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded border border-[#C23B22] bg-[#FCEAE6] px-3 py-2 text-xs text-[#9A2B17]">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-[#E5E2DC]">
          <span className="text-xs text-[#44403C]">
            Next step: Inspect masked PII tokens, confirm extracted fields, and preview Org Routing.
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-[#C23B22] px-6 py-2.5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#A6311B] transition-subtle disabled:opacity-50"
          >
            {submitting ? 'Compiling Record...' : 'Compile Case Record'}
          </button>
        </div>
      </form>
    </main>
  );
}
