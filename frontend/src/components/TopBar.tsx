import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Menu, X } from 'lucide-react';
import { GlassButton, GlassSelect, GlassTabs } from '@/components/liquid-glass';
import { api, getRuntimeMode } from '../lib/api';
import type { OrgProfileItem } from '../types';

export function TopBar({ activeCaseId }: { activeCaseId?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [orgs, setOrgs] = useState<OrgProfileItem[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    api.listOrgs().then((res) => setOrgs(res.orgs)).catch(() => {});
  }, [location.pathname]);

  const currentRolePath = location.pathname.startsWith('/sandbox/')
    ? location.pathname
    : location.pathname.startsWith('/logs/outbound')
      ? '/logs/outbound'
      : 'user';

  const fintechRoles = [
    { label: 'PayEasy', path: '/sandbox/payeasy' },
    { label: 'Northfield', path: '/sandbox/northfield_bank' },
    { label: 'NCRP', path: '/sandbox/cyber_intake' },
  ];

  const extraOrgs = orgs.filter(
    (o) => !['payeasy', 'northfield_bank', 'cyber_intake'].includes(o.slug) && o.active,
  );

  const handleRoleChange = (val: string) => {
    if (val === 'user') {
      navigate(activeCaseId ? `/cases/${activeCaseId}/track` : '/');
    } else {
      navigate(val);
    }
    setMobileOpen(false);
  };

  const userViewPath = activeCaseId ? `/cases/${activeCaseId}/track` : '/';
  const isUserView = !location.pathname.startsWith('/sandbox/') && !location.pathname.startsWith('/logs/');
  const runtimeLabel = getRuntimeMode() === 'browser_sandbox' ? 'Browser Engine' : 'FastAPI + SQLite';

  return (
    <header className="sticky top-0 z-30 border-b border-[#2A2926] bg-[#141413] text-[#F8F7F4]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-4 min-w-0 shrink-0">
          <Link
            to="/"
            className="flex items-center gap-2 text-[#FFFFFF] no-underline shrink-0"
          >
            <span className="h-2 w-2 rounded-full bg-[#C23B22]" aria-hidden="true" />
            <span className="font-serif-title text-xl font-semibold tracking-tight">ResolveRail</span>
            <span className="hidden 2xl:inline font-mono-code text-[11px] text-[#D6D3CD] border border-[#3A3834] px-1.5 py-0.5 rounded whitespace-nowrap">
              {runtimeLabel}
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 whitespace-nowrap" aria-label="Workspace Navigation">
            <Link
              to="/"
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-subtle ${
                location.pathname === '/' ? 'bg-[#2A2926] text-[#FFFFFF]' : 'text-[#A8A29E] hover:text-[#FFFFFF]'
              }`}
            >
              Intake
            </Link>
            <Link
              to="/hub"
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-subtle ${
                location.pathname === '/hub' ? 'bg-[#2A2926] text-[#FFFFFF]' : 'text-[#A8A29E] hover:text-[#FFFFFF]'
              }`}
            >
              Org Hub
            </Link>
            <Link
              to="/profiles"
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-subtle ${
                location.pathname === '/profiles' ? 'bg-[#2A2926] text-[#FFFFFF]' : 'text-[#A8A29E] hover:text-[#FFFFFF]'
              }`}
            >
              Org Profiles
            </Link>
            <Link
              to="/telemetry"
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-subtle ${
                location.pathname === '/telemetry' ? 'bg-[#2A2926] text-[#FFFFFF]' : 'text-[#A8A29E] hover:text-[#FFFFFF]'
              }`}
            >
              DPDP Telemetry
            </Link>
          </nav>
        </div>

        {/* Desktop Role Switcher (Liquid Glass Lens Tabs) */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <GlassTabs
            aria-label="Perspective Switcher"
            size="md"
            value={isUserView ? userViewPath : currentRolePath}
            onValueChange={(val: string) => navigate(val)}
            highlightClassName="bg-[#C23B22]"
            activeTextClassName="text-[#FFFFFF]"
            className="bg-[#232220] text-[#D6D3CD] border border-[#32302C]"
            options={[
              { value: userViewPath, label: 'User View' },
              ...fintechRoles.map((r) => ({ value: r.path, label: r.label })),
              { value: '/logs/outbound', label: 'Outbound Log' },
            ]}
          />

          {extraOrgs.length > 0 && (
            <div className="relative">
              <select
                aria-label="Other Organization Consoles"
                value={extraOrgs.some((o) => `/sandbox/${o.slug}` === location.pathname) ? location.pathname : ''}
                onChange={(e) => e.target.value && handleRoleChange(e.target.value)}
                className="appearance-none rounded border border-[#3A3834] bg-[#1E1E1C] pl-2.5 pr-6 py-1 text-xs font-medium text-[#F8F7F4] focus:outline-none focus:border-[#FFFFFF]"
              >
                <option value="">More ({extraOrgs.length})</option>
                {extraOrgs.map((o) => (
                  <option key={o.slug} value={`/sandbox/${o.slug}`}>
                    {o.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A8A29E]" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Mobile Role Switcher (Liquid GlassSelect) + Menu Toggle */}
        <div className="flex md:hidden items-center gap-2">
          <GlassSelect
            label={<span className="sr-only">Role View</span>}
            tempo="quick"
            value={currentRolePath}
            onValueChange={(v) => v && handleRoleChange(v)}
            className="!w-40 !gap-0 [&_button]:!h-9 [&_button]:!text-xs [&_button]:!bg-[#232220] [&_button]:!text-[#F8F7F4] [&_button]:!border-[#3A3834]"
            options={[
              { value: 'user', label: 'User View' },
              ...orgs.filter((o) => o.active).map((o) => ({
                value: `/sandbox/${o.slug}`,
                label: o.name.replace(' (Demo)', ''),
              })),
              { value: '/logs/outbound', label: 'Outbound Log' },
            ]}
          />
          <GlassButton
            size="sm"
            material="clear"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="!px-2.5 !bg-[#232220] !text-[#F8F7F4] !border-[#3A3834]"
          >
            {mobileOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </GlassButton>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#2A2926] bg-[#181816] px-4 py-3.5 flex flex-col gap-2 md:hidden animate-slide-down">
          {[
            { to: '/', label: 'New Case Intake', tag: 'Step 1' },
            { to: '/hub', label: 'Org Consoles & Relay Hub', tag: 'Workspaces' },
            { to: '/profiles', label: 'Org Profiles & Hot-Swap', tag: 'Protocol' },
            { to: '/telemetry', label: 'DPDP Aggregated Telemetry', tag: 'k >= 5' },
            { to: '/logs/outbound', label: 'Outbound Mail & Webhook Log', tag: 'Relay' },
          ].map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`touch-target flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                  active
                    ? 'border-[#C23B22]/60 bg-[#262522] text-[#FFFFFF]'
                    : 'border-[#2E2D29] bg-[#201F1D] text-[#E7E5E4] hover:border-[#44403C]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#C23B22]' : 'bg-[#57534E]'}`}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
                <span className="font-mono-code text-[11px] text-[#A8A29E]">{item.tag}</span>
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
