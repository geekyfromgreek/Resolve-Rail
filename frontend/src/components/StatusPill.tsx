import type { NormalizedStatus } from '../types';

const STATUS_STYLES: Record<NormalizedStatus, { bg: string; text: string; dot: string; label: string }> = {
  submitted: { bg: 'bg-[#F2EFE9]', text: 'text-[#57534E]', dot: 'bg-[#57534E]', label: 'Submitted' },
  acknowledged: { bg: 'bg-[#EEF2F6]', text: 'text-[#1E3A5F]', dot: 'bg-[#1E3A5F]', label: 'Acknowledged' },
  in_progress: { bg: 'bg-[#FEF3C7]', text: 'text-[#92400E]', dot: 'bg-[#D97706]', label: 'In Progress' },
  needs_info: { bg: 'bg-[#FCEAE6]', text: 'text-[#9A2B17]', dot: 'bg-[#C23B22]', label: 'Needs Info' },
  resolved: { bg: 'bg-[#EAF4EE]', text: 'text-[#166534]', dot: 'bg-[#15803D]', label: 'Resolved' },
  rejected: { bg: 'bg-[#F3E8E8]', text: 'text-[#7F1D1D]', dot: 'bg-[#991B1B]', label: 'Rejected' },
  escalated: { bg: 'bg-[#FCEAE6]', text: 'text-[#8C2311]', dot: 'bg-[#C23B22]', label: 'Escalated' },
  failed: { bg: 'bg-[#F3E8E8]', text: 'text-[#7F1D1D]', dot: 'bg-[#991B1B]', label: 'Failed' },
  awaiting_parent_ref: { bg: 'bg-[#F2EFE9]', text: 'text-[#57534E]', dot: 'bg-[#78716C]', label: 'Awaiting Ref' },
};

export function StatusPill({ status, rawStatus }: { status: NormalizedStatus; rawStatus?: string }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.submitted;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.bg} ${s.text}`}
      title={rawStatus ? `Raw org status: ${rawStatus}` : undefined}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      <span>{s.label}</span>
    </span>
  );
}
