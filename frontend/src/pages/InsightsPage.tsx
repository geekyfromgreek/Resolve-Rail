import { useState } from 'react';
import { GlassTabs } from '@/components/liquid-glass';
import { OrgProfilesPage } from './OrgProfilesPage';
import { TelemetryPage } from './TelemetryPage';

export function InsightsPage() {
  const [section, setSection] = useState<'telemetry' | 'profiles'>('telemetry');

  return (
    <div className="space-y-2">
      <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="text-xs font-medium text-[#57534E]">
          Privacy Analytics &amp; Org Profiles
        </span>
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
