import { Link } from 'react-router-dom';

interface StepProgressProps {
  caseId: string;
  currentStep: 'plan' | 'drafts' | 'track' | 'resolved';
  status: string;
}

export function StepProgress({ caseId, currentStep, status }: StepProgressProps) {
  const canDraft = ['ROUTED', 'COMPOSED', 'APPROVED', 'DISPATCHING', 'ACTIVE', 'RESOLVED'].includes(status);
  const canTrack = ['ACTIVE', 'RESOLVED', 'DISPATCHING'].includes(status);

  const steps = [
    { key: 'intake', label: '1. Intake', to: '/', enabled: true },
    { key: 'plan', label: '2. Review & Route', to: `/cases/${caseId}/plan`, enabled: true },
    { key: 'drafts', label: '3. Consent Gate', to: `/cases/${caseId}/drafts`, enabled: canDraft },
    { key: 'track', label: '4. Live Tracker', to: `/cases/${caseId}/track`, enabled: canTrack },
    { key: 'resolved', label: '5. Forensic Record', to: `/cases/${caseId}/resolved`, enabled: canTrack },
  ];

  return (
    <div className="border-b border-[#D8D3C8] bg-[#EFECE5]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 overflow-x-auto px-4 py-2 sm:px-6">
        <div className="flex items-center gap-2 sm:gap-4 text-xs whitespace-nowrap">
          {steps.map((s, idx) => {
            const active = s.key === currentStep;
            return (
              <div key={s.key} className="flex items-center gap-2 sm:gap-4">
                {s.enabled ? (
                  <Link
                    to={s.to}
                    className={`py-1 font-semibold transition-subtle ${
                      active
                        ? 'text-[#C23B22] border-b-2 border-[#C23B22]'
                        : 'text-[#44403C] hover:text-[#141413]'
                    }`}
                  >
                    {s.label}
                  </Link>
                ) : (
                  <span className="py-1 text-[#A8A29E]">{s.label}</span>
                )}
                {idx < steps.length - 1 && <span className="text-[#C7C1B5]">/</span>}
              </div>
            );
          })}
        </div>
        <span className="hidden sm:inline font-mono-code text-[11px] font-medium text-[#141413] bg-[#FFFFFF] border border-[#D8D3C8] px-2 py-0.5 rounded shrink-0">
          {caseId}
        </span>
      </div>
    </div>
  );
}
