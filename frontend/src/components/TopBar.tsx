import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Menu, X } from 'lucide-react';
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

        {/* Desktop Role Switcher */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded border border-[#2F2E2A] bg-[#1E1E1C] p-0.5 whitespace-nowrap">
            <Link
              to={userViewPath}
              className={`px-2.5 py-1 text-xs font-medium rounded-sm whitespace-nowrap transition-subtle ${
                isUserView ? 'bg-[#FFFFFF] text-[#141413]' : 'text-[#D6D3CD] hover:text-[#FFFFFF]'
              }`}
            >
              User View
            </Link>
            {fintechRoles.map((r) => (
              <Link
                key={r.path}
                to={r.path}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm whitespace-nowrap transition-subtle ${
                  location.pathname === r.path
                    ? 'bg-[#C23B22] text-[#FFFFFF]'
                    : 'text-[#D6D3CD] hover:text-[#FFFFFF]'
                }`}
              >
                {r.label}
              </Link>
            ))}
            <Link
              to="/logs/outbound"
              className={`px-2.5 py-1 text-xs font-medium rounded-sm whitespace-nowrap transition-subtle ${
                location.pathname === '/logs/outbound'
                  ? 'bg-[#FFFFFF] text-[#141413]'
                  : 'text-[#D6D3CD] hover:text-[#FFFFFF]'
              }`}
            >
              Outbound Log
            </Link>
          </div>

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

        {/* Mobile Role Switcher + Menu Toggle */}
        <div className="flex md:hidden items-center gap-2">
          <select
            aria-label="Switch Role View"
            value={currentRolePath}
            onChange={(e) => handleRoleChange(e.target.value)}
            className="max-w-[175px] rounded border border-[#3A3834] bg-[#1E1E1C] px-2.5 py-1.5 text-xs font-medium text-[#F8F7F4]"
          >
            <option value="user">User View</option>
            {orgs.filter((o) => o.active).map((o) => (
              <option key={o.slug} value={`/sandbox/${o.slug}`}>
                {o.name}
              </option>
            ))}
            <option value="/logs/outbound">Outbound Mail & Webhook Log</option>
          </select>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex items-center justify-center rounded border border-[#3A3834] bg-[#1E1E1C] p-2 text-[#F8F7F4]"
          >
            {mobileOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#2A2926] bg-[#1E1E1C] px-4 py-3 flex flex-col gap-2 md:hidden">
          <Link to="/" onClick={() => setMobileOpen(false)} className="touch-target flex items-center text-sm font-medium text-[#F8F7F4]">
            New Case Intake
          </Link>
          <Link to="/profiles" onClick={() => setMobileOpen(false)} className="touch-target flex items-center text-sm font-medium text-[#F8F7F4]">
            Org Profiles &amp; Hot-Swap
          </Link>
          <Link to="/telemetry" onClick={() => setMobileOpen(false)} className="touch-target flex items-center text-sm font-medium text-[#F8F7F4]">
            DPDP Aggregated Telemetry
          </Link>
          <Link to="/logs/outbound" onClick={() => setMobileOpen(false)} className="touch-target flex items-center text-sm font-medium text-[#F8F7F4]">
            Outbound Mail &amp; Webhook Log
          </Link>
        </div>
      )}
    </header>
  );
}
