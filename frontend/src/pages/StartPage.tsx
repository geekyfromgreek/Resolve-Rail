import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Paperclip, X } from 'lucide-react';
import { GlassActionButton, GlassCard, GlassTabs } from '@/components/liquid-glass';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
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
  const [previewDoc, setPreviewDoc] = useState<{
    filename: string;
    category: string;
  } | null>(null);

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

  const compileCaseAction = async () => {
    if (!rawText.trim()) {
      const msg = 'Enter a dispute description or select a scenario first.';
      setError(msg);
      throw new Error(msg);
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
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await compileCaseAction().catch(() => {});
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-7 space-y-5 border-b border-[#D8D3C8] pb-6 animate-rise">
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
          <div className="lg:col-span-4 relative">
            <GlassCard
              material="tinted"
              className="rounded-2xl bg-[#141413]/92 p-4 text-[#F8F7F4] border border-white/15"
              optics={{ borderColor: '#ffffff', borderAlpha: 0.25 }}
            >
              <div className="flex items-center justify-between border-b border-white/15 pb-2">
                <span className="font-mono-code text-[11px] uppercase tracking-wider text-[#D6D3CD]">
                  System Mode
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#FFFFFF]">
                  <span className="h-2 w-2 rounded-full bg-[#C23B22] animate-dot-pulse" aria-hidden="true" />
                  {useCachedAi ? 'Offline Ready' : 'Live LLM'}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 font-mono-code text-[11px] tabular-nums">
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
            </GlassCard>
          </div>
        </div>

        {/* Plain-English 3-Step Flow Bar (Liquid Glass Refraction) */}
        <GlassCard
          tint={0.76}
          blur={1}
          className="rounded-2xl border border-black/10 p-3.5 text-xs animate-rise-delay-1"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="flex items-baseline gap-2 sm:border-r sm:border-[#D8D3C8] sm:pr-3">
              <span className="font-mono-code font-semibold text-[#C23B22]">01</span>
              <span className="text-[#44403C]"><strong className="text-[#141413]">Describe once:</strong> Aadhaar, PAN, and account numbers are masked on your device.</span>
            </div>
            <div className="flex items-baseline gap-2 sm:border-r sm:border-[#D8D3C8] sm:px-3">
              <span className="font-mono-code font-semibold text-[#1E3A5F]">02</span>
              <span className="text-[#44403C]"><strong className="text-[#141413]">Review per org:</strong> See exactly which fields and files each organization receives.</span>
            </div>
            <div className="flex items-baseline gap-2 sm:pl-3">
              <span className="font-mono-code font-semibold text-[#141413]">03</span>
              <span className="text-[#44403C]"><strong className="text-[#141413]">Approve &amp; track:</strong> Ticket references pass automatically between organizations.</span>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Scenario Loader Strip */}
      <section aria-label="Demo Scenarios" className="mb-6 animate-rise-delay-2">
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
              <GlassCard
                key={sc.id}
                tint={active ? 0.92 : 0.72}
                blur={1}
                onClick={() => applyScenario(sc)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    applyScenario(sc);
                  }
                }}
                className={`text-left rounded-2xl border p-4 cursor-pointer hover-lift transition-subtle ${
                  active
                    ? 'border-[#C23B22] border-l-4 border-l-[#C23B22]'
                    : 'border-black/10 hover:border-[#141413]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${active ? 'text-[#C23B22]' : 'text-[#141413]'}`}>{sc.title}</span>
                  <span className="font-mono-code text-[10px] rounded bg-[#EFECE5] px-1.5 py-0.5 text-[#44403C] shrink-0">
                    {orgCountBadge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#57534E] leading-snug">{sc.subtitle}</p>
              </GlassCard>
            );
          })}
        </div>
      </section>

      <GlassCard tint={0.88} blur={1} className="rounded-2xl border border-black/10 border-t-2 border-t-[#141413] animate-rise-delay-3">
      <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E5E2DC] pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-[#141413]">Input Language:</span>
            <GlassTabs
              aria-label="Input language"
              size="md"
              value={language}
              onValueChange={handleLanguageSwitch}
              highlightClassName="bg-[#FFFFFF] text-[#141413]"
              className="bg-[#EFECE5]"
              options={[
                { value: 'en', label: 'English' },
                { value: 'mr', label: 'Marathi' },
                { value: 'hi', label: 'Hindi' },
              ]}
            />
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
              <ul className="mt-3 space-y-2 border-t border-[#D8D3C8] pt-3">
                {sampleAttachments.map((att, i) => (
                  <li
                    key={`${att.filename}-${i}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF]/90 px-3 py-2 text-xs transition-all duration-150 hover:border-[#141413]/40 hover:shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ filename: att.filename, category: att.category })}
                      className="flex flex-1 flex-wrap items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <span className="font-mono-code font-medium text-[#141413] truncate hover:text-[#C23B22] transition-colors">
                        {att.filename}
                      </span>
                      <span className="rounded-md bg-[#F8F7F4] border border-[#D8D3C8] px-2 py-0.5 text-[11px] font-medium text-[#44403C]">
                        {humanCategoryLabel(att.category)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EFECE5] px-2 py-0.5 text-[10px] font-semibold text-[#141413]">
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Preview
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${att.filename}`}
                      onClick={() => setSampleAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#57534E] hover:text-[#C23B22] p-1.5 rounded-md hover:bg-[#FCEAE6] transition-colors"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
                {uploadedFiles.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF]/90 px-3 py-2 text-xs transition-all duration-150 hover:border-[#141413]/40"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ filename: f.name, category: 'uploaded_document' })}
                      className="flex flex-1 items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <span className="font-mono-code font-medium text-[#141413] truncate hover:text-[#C23B22] transition-colors">
                        {f.name}
                      </span>
                      <span className="font-mono-code text-[11px] text-[#57534E] tabular-nums">
                        {(f.size / 1024).toFixed(1)} KB
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EFECE5] px-2 py-0.5 text-[10px] font-semibold text-[#141413]">
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Preview
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setUploadedFiles((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#57534E] hover:text-[#C23B22] p-1.5 rounded-md hover:bg-[#FCEAE6] transition-colors"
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
          <div
            className="inline-flex justify-end touch-pan-y"
            onTouchStart={(e) => {
              (e.currentTarget as any)._sx = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              const sx = (e.currentTarget as any)._sx;
              if (typeof sx === 'number' && e.changedTouches[0].clientX - sx > 36 && !submitting) {
                compileCaseAction().catch(() => {});
              }
            }}
          >
            <GlassActionButton
              size="md"
              material="tinted"
              className="bg-[#C23B22] text-[#FFFFFF]"
              pendingLabel="Compiling..."
              successLabel="Compiled"
              errorLabel="Check Input"
              disabled={submitting}
              onAction={compileCaseAction}
              sweep={{ from: 'center', colors: ['#7F1D1D', '#C23B22', '#E06D53', '#FCEAE6'] }}
            >
              Compile Case Record
            </GlassActionButton>
          </div>
        </div>
      </form>
      </GlassCard>
      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </main>
  );
}
