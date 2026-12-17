import { useState } from 'react';
import { GlassTabs } from '@/components/liquid-glass';
import { OrgProfilesPage } from './OrgProfilesPage';
import { TelemetryPage } from './TelemetryPage';

export function InsightsPage() {
  const [section, setSection] = useState<'telemetry' | 'profiles'>('telemetry');

  return (
    <div className="space-y-2">
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="inline-block rounded bg-[#141413] px-2 py-0.5 font-mono-code text-[10px] font-medium uppercase tracking-wider text-[#F8F7F4]">
            Governance &amp; Extensibility
          </span>
        </div>
        <GlassTabs
          aria-label="Insights Category"
          size="md"
          value={section}
          onValueChange={setSection}
          highlightClassName="bg-[#FFFFFF]"
          activeTextClassName="text-[#C23B22]"
          className="bg-[#EFECE5] self-start sm:self-auto"
          options={[
            { value: 'telemetry', label: 'DPDP Telemetry' },
            { value: 'profiles', label: 'Org Profiles & Hot-Swap' },
          ]}
        />
      </div>

      <div key={section} className="animate-screen-enter">
        {section === 'telemetry' ? <TelemetryPage /> : <OrgProfilesPage />}
      </div>
    </div>
  );
}
