import { Activity, BarChart3, Building2, FilePlus2 } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export function BottomNav({ activeCaseId }: { activeCaseId?: string }) {
  const location = useLocation();
  const path = location.pathname;

  // Hide dock on mobile Consent Gate where sticky Slide-to-Dispatch bar owns the bottom edge
  if (path.includes('/drafts')) {
    return null;
  }

  const trackTarget = activeCaseId ? `/cases/${activeCaseId}/track` : '/cases/demo/track';
  const items = [
    {
      to: '/',
      label: 'Intake',
      icon: FilePlus2,
      active: path === '/' || path.includes('/plan'),
    },
    {
      to: activeCaseId ? `/cases/${activeCaseId}/track` : '/hub?tab=cases',
      label: 'Track',
      icon: Activity,
      active: path.includes('/track') || path.includes('/resolved') || (path === '/hub' && location.search.includes('cases')),
    },
    {
      to: '/hub',
      label: 'Orgs',
      icon: Building2,
      active: (path === '/hub' && !location.search.includes('cases')) || path.startsWith('/sandbox/') || path.startsWith('/logs/'),
    },
    {
      to: '/insights',
      label: 'Insights',
      icon: BarChart3,
      active: path === '/insights' || path === '/telemetry' || path === '/profiles',
    },
  ];

  // Keep reference clean without unused warning
  void trackTarget;

  return (
    <nav
      aria-label="Mobile App Navigation"
      className="fixed inset-x-0 bottom-0 z-40 md:hidden app-dock-glass pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.to}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 px-1 text-[11px] font-medium transition-all duration-150 press-scale no-underline ${
                item.active
                  ? 'bg-[#C23B22] text-[#FFFFFF] shadow-sm'
                  : 'text-[#A8A29E] hover:text-[#F8F7F4]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="leading-tight tracking-tight">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
