import { useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { TopBar } from './components/TopBar';
import { DraftsConsentPage } from './pages/DraftsConsentPage';
import { OrgProfilesPage } from './pages/OrgProfilesPage';
import { OutboundLogPage } from './pages/OutboundLogPage';
import { PlanPage } from './pages/PlanPage';
import { ResolvedPage } from './pages/ResolvedPage';
import { SandboxConsolePage } from './pages/SandboxConsolePage';
import { SecureReceiverPage } from './pages/SecureReceiverPage';
import { StartPage } from './pages/StartPage';
import { TelemetryPage } from './pages/TelemetryPage';
import { TrackerPage } from './pages/TrackerPage';

export function App() {
  const [activeCaseId, setActiveCaseId] = useState<string | undefined>(undefined);

  return (
    <HashRouter>
      <div className="architectural-backdrop" aria-hidden="true" />
      <div className="min-h-screen flex flex-col text-[#141413]">
        <TopBar activeCaseId={activeCaseId} />
        <div className="flex-1">
          <Routes>
            <Route path="/" element={<StartPage onCaseActive={setActiveCaseId} />} />
            <Route path="/cases/:id/plan" element={<PlanPage onCaseActive={setActiveCaseId} />} />
            <Route path="/cases/:id/drafts" element={<DraftsConsentPage onCaseActive={setActiveCaseId} />} />
            <Route path="/cases/:id/track" element={<TrackerPage onCaseActive={setActiveCaseId} />} />
            <Route path="/cases/:id/resolved" element={<ResolvedPage onCaseActive={setActiveCaseId} />} />
            <Route path="/sandbox/:org" element={<SandboxConsolePage activeCaseId={activeCaseId} />} />
            <Route path="/logs/outbound" element={<OutboundLogPage />} />
            <Route path="/receiver/:token" element={<SecureReceiverPage />} />
            <Route path="/profiles" element={<OrgProfilesPage />} />
            <Route path="/telemetry" element={<TelemetryPage />} />
          </Routes>
        </div>
        <footer className="border-t border-[#E5E2DC] bg-[#FFFFFF]/80 backdrop-blur-sm mt-12">
          <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#57534E]">
            <span>ResolveRail Prototype: Cross-Organization Resolution Middleware (PS-05)</span>
            <span className="font-mono-code text-[11px]">
              Fictional Sandbox Organizations Only | Zero Stored Credentials
            </span>
          </div>
        </footer>
      </div>
    </HashRouter>
  );
}

export default App;
