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
      <div className="min-h-screen bg-[#F8F7F4] text-[#141413]">
        <TopBar activeCaseId={activeCaseId} />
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
    </HashRouter>
  );
}

export default App;
