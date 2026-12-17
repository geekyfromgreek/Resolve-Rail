import { FileCode2, FileImage, FileText, Lock, ShieldCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import { GlassButton } from '@/components/liquid-glass';
import type { EvidenceItem } from '../types';

interface Props {
  doc: {
    filename: string;
    category: string;
    policyNote?: string;
    blocked?: boolean;
  } | null;
  onClose: () => void;
}

interface DemoContent {
  title: string;
  subtitle: string;
  kind: 'receipt' | 'chat' | 'statement' | 'json' | 'kyc' | 'generic';
  rows?: { label: string; value: string; mono?: boolean; highlight?: boolean }[];
  messages?: { sender: 'Caller' | 'Citizen'; time: string; text: string }[];
  ledger?: { date: string; ref: string; narration: string; debit?: string; credit?: string; bal: string }[];
  jsonText?: string;
  notice?: string;
}

function getDemoContent(filename: string, category: string): DemoContent {
  const lower = filename.toLowerCase();

  if (lower.includes('upi_debit_receipt')) {
    return {
      title: 'PayEasy UPI Transaction Receipt',
      subtitle: 'Generated from payment app debit confirmation',
      kind: 'receipt',
      rows: [
        { label: 'Status', value: 'DEBITED (DISPUTED)', highlight: true },
        { label: 'Amount', value: 'INR 24,500.00', mono: true, highlight: true },
        { label: 'UPI Txn ID', value: 'PE2026121709142288', mono: true },
        { label: 'NPCI RRN', value: '634918274512', mono: true },
        { label: 'Payer VPA', value: 'aarav.d@payeasy', mono: true },
        { label: 'Payee VPA', value: 'merchantrefund.desk@okaxis', mono: true },
        { label: 'Timestamp', value: '17 Dec 2026, 09:14:00 IST', mono: true },
        { label: 'Remitter Bank', value: 'Northfield Bank (Acct ****4821)', mono: true },
      ],
      notice: 'Permitted for PayEasy UPI, Northfield Bank, and Cybercrime NCRP Intake.',
    };
  }

  if (lower.includes('scammer_whatsapp_chat')) {
    return {
      title: 'Caller / Impersonator Chat Export',
      subtitle: 'WhatsApp conversation log (+91 98XXXXXX11)',
      kind: 'chat',
      messages: [
        {
          sender: 'Caller',
          time: '09:11 IST',
          text: 'Hello, calling from SwiftExpress Parcel Desk. Your COD parcel refund of INR 2,450 is pending verification.',
        },
        {
          sender: 'Citizen',
          time: '09:12 IST',
          text: 'I already paid online. Why do I need to approve a request?',
        },
        {
          sender: 'Caller',
          time: '09:13 IST',
          text: 'Please enter your UPI PIN on the PayEasy collect prompt (merchantrefund.desk@okaxis) to receive the credit.',
        },
        {
          sender: 'Citizen',
          time: '09:15 IST',
          text: 'INR 24,500 was debited instead of credited. Returning my call?',
        },
      ],
      notice: 'Shared with PayEasy UPI and Cybercrime NCRP. Withheld from Northfield Bank per banking evidence policy.',
    };
  }

  if (lower.includes('northfield_mini_statement')) {
    return {
      title: 'Northfield Bank Mini-Statement Extract',
      subtitle: 'Account ****4821 | Savings Regular | Masked Local Copy',
      kind: 'statement',
      ledger: [
        { date: '17 Dec 2026', ref: 'OPEN-BAL', narration: 'Opening Balance', bal: 'INR 68,420.50' },
        {
          date: '17 Dec 2026',
          ref: 'UPI/634918274512',
          narration: 'UPI/DR/merchantrefund.desk@okaxis',
          debit: 'INR 24,500.00',
          bal: 'INR 43,920.50',
        },
        { date: '17 Dec 2026', ref: 'CLOSE-BAL', narration: 'Available Closing Balance', bal: 'INR 43,920.50' },
      ],
      notice: 'Shared with Northfield Bank and Cybercrime NCRP. Withheld from PayEasy UPI per app privacy policy.',
    };
  }

  if (lower.includes('golden_hour_timeline') || lower.endsWith('.json')) {
    return {
      title: 'Golden-Hour Forensic Timeline',
      subtitle: 'Structured incident sequence for Cybercrime NCRP & Rail Ledger',
      kind: 'json',
      jsonText: JSON.stringify(
        {
          incident_type: 'upi_collect_impersonation',
          golden_hour_elapsed_sec: 285,
          events: [
            { t: '2026-12-17T09:11:20+05:30', actor: 'suspect', event: 'impersonation_call_initiated' },
            { t: '2026-12-17T09:13:40+05:30', actor: 'suspect', event: 'collect_request_sent_okaxis' },
            { t: '2026-12-17T09:14:00+05:30', actor: 'npci_rail', event: 'debit_settled_inr_24500', rrn: '634918274512' },
            { t: '2026-12-17T09:18:45+05:30', actor: 'citizen', event: 'resolverail_freeze_intake_started' },
          ],
        },
        null,
        2,
      ),
      notice: 'Structured JSON timeline formatted for NCRP Cybercrime Intake.',
    };
  }

  if (lower.includes('aadhaar') || lower.includes('pan_') || lower.includes('government_id')) {
    return {
      title: 'Masked Government Identity Document',
      subtitle: 'Protected by ResolveRail default-deny privacy boundary',
      kind: 'kyc',
      rows: [
        { label: 'Document Type', value: lower.includes('aadhaar') ? 'Aadhaar e-KYC Copy' : 'Government Identity Card' },
        { label: 'Holder Name', value: 'Aarav Deshmukh' },
        { label: 'Masked Identifier', value: lower.includes('aadhaar') ? 'XXXX XXXX 7712' : 'ABCDE****F', mono: true },
        { label: 'Local Policy Status', value: 'Default-Deny (Withheld unless explicitly permitted)', highlight: true },
      ],
      notice: 'Raw identity documents stay on your device unless an organization profile explicitly requires and receives consent for them.',
    };
  }

  if (lower.includes('preauth') || lower.includes('discharge') || lower.includes('lab_') || lower.includes('ecard')) {
    return {
      title: filename,
      subtitle: `HealthTech Claim Document (${category})`,
      kind: 'receipt',
      rows: [
        { label: 'Claim Reference', value: 'CLM-2026-99412', mono: true },
        { label: 'Policy ID', value: 'SHIELD-MED-882104', mono: true },
        { label: 'Hospital', value: 'City Care Hospital' },
        { label: 'TPA', value: 'MedLink TPA Services' },
        { label: 'Insurer', value: 'Shield Health Insurance' },
        { label: 'Document Class', value: category, mono: true },
      ],
      notice: 'Routed selectively across Hospital, TPA, and Insurer according to medical privacy policies.',
    };
  }

  if (lower.includes('order_invoice') || lower.includes('parcel_damage')) {
    return {
      title: filename,
      subtitle: `Marketplace & Courier Evidence (${category})`,
      kind: 'receipt',
      rows: [
        { label: 'Order ID', value: 'ORD-7741209', mono: true },
        { label: 'Waybill / AWB', value: 'AWB-ST9941208', mono: true },
        { label: 'Marketplace', value: 'Aurora Marketplace' },
        { label: 'Courier', value: 'SwiftTrack Courier' },
        { label: 'Document Class', value: category, mono: true },
      ],
      notice: 'Hot-Swap External Org Profile evidence preview.',
    };
  }

  return {
    title: filename,
    subtitle: `Attached Evidence (${category})`,
    kind: 'generic',
    rows: [
      { label: 'Filename', value: filename, mono: true },
      { label: 'Category', value: category, mono: true },
      { label: 'Boundary Mode', value: 'Local verification active' },
    ],
  };
}

export function DocumentPreviewModal({ doc, onClose }: Props) {
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;

  const content = getDemoContent(doc.filename, doc.category);
  const Icon =
    doc.filename.endsWith('.png') || doc.filename.endsWith('.jpg')
      ? FileImage
      : doc.filename.endsWith('.json')
        ? FileCode2
        : FileText;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${doc.filename}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] shadow-2xl overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E2DC] bg-[#F8F7F4] px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D8D3C8] bg-[#FFFFFF] text-[#141413]">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-mono-code text-xs font-semibold text-[#141413] truncate">
                {doc.filename}
              </div>
              <div className="text-xs text-[#57534E] mt-0.5">{content.title}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document preview"
            className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#EFECE5] hover:text-[#141413] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#57534E]">{content.subtitle}</span>
            {doc.blocked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FCEAE6] border border-[#C23B22]/30 px-2.5 py-0.5 font-mono-code text-[11px] font-medium text-[#9A2B17]">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Withheld by Policy
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F5EC] border border-[#15803D]/25 px-2.5 py-0.5 font-mono-code text-[11px] font-medium text-[#15803D]">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Local Preview
              </span>
            )}
          </div>

          {content.rows && (
            <div className="rounded-xl border border-[#E5E2DC] bg-[#F8F7F4]/70 divide-y divide-[#E5E2DC]">
              {content.rows.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs">
                  <span className="text-[#57534E]">{r.label}</span>
                  <span
                    className={`text-right ${r.mono ? 'font-mono-code tabular-nums' : ''} ${
                      r.highlight ? 'font-semibold text-[#C23B22]' : 'font-medium text-[#141413]'
                    }`}
                  >
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {content.messages && (
            <div className="space-y-2.5 rounded-xl border border-[#E5E2DC] bg-[#F8F7F4] p-3.5">
              {content.messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl px-3 py-2 text-xs max-w-[88%] ${
                    m.sender === 'Caller'
                      ? 'bg-[#FFFFFF] border border-[#E5E2DC] text-[#141413]'
                      : 'ml-auto bg-[#141413] text-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10px] opacity-70 mb-1 font-mono-code">
                    <span>{m.sender}</span>
                    <span>{m.time}</span>
                  </div>
                  <p className="leading-relaxed">{m.text}</p>
                </div>
              ))}
            </div>
          )}

          {content.ledger && (
            <div className="overflow-x-auto rounded-xl border border-[#E5E2DC]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E2DC] font-mono-code text-[10px] uppercase text-[#57534E]">
                  <tr>
                    <th className="px-3 py-2">Ref</th>
                    <th className="px-3 py-2">Narration</th>
                    <th className="px-3 py-2 text-right">Debit</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC] font-mono-code text-[11px] tabular-nums">
                  {content.ledger.map((row) => (
                    <tr key={row.ref} className={row.debit ? 'bg-[#FCEAE6]/35' : 'bg-[#FFFFFF]'}>
                      <td className="px-3 py-2 text-[#57534E] whitespace-nowrap">{row.ref}</td>
                      <td className="px-3 py-2 text-[#141413]">{row.narration}</td>
                      <td className="px-3 py-2 text-right text-[#C23B22] font-semibold whitespace-nowrap">
                        {row.debit || ''}
                      </td>
                      <td className="px-3 py-2 text-right text-[#141413] whitespace-nowrap">{row.bal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {content.jsonText && (
            <pre className="rounded-xl border border-[#E5E2DC] bg-[#141413] p-3.5 font-mono-code text-[11px] text-[#F8F7F4] overflow-x-auto leading-relaxed">
              {content.jsonText}
            </pre>
          )}

          {(doc.policyNote || content.notice) && (
            <div className="rounded-xl border border-[#E5E2DC] bg-[#F8F7F4] px-3.5 py-2.5 text-xs text-[#44403C]">
              {doc.policyNote || content.notice}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[#E5E2DC] bg-[#F8F7F4] px-5 py-3">
          <GlassButton size="sm" material="clear" onClick={onClose}>
            Close Preview
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

export function evidenceToPreviewDoc(att: EvidenceItem, blocked = false, policyNote?: string) {
  return {
    filename: att.filename,
    category: att.category,
    blocked,
    policyNote,
  };
}
