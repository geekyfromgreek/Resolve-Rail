export type NormalizedStatus =
  | 'submitted'
  | 'acknowledged'
  | 'in_progress'
  | 'needs_info'
  | 'resolved'
  | 'rejected'
  | 'escalated'
  | 'failed'
  | 'awaiting_parent_ref';

export interface PiiReportEntry {
  field: string;
  redacted_source: string;
  masked_token: string;
  rule_applied: string;
}

export interface EvidenceItem {
  id: string;
  case_id: string;
  filename: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  storage_path: string;
  preview_note: string;
  created_at: string;
  withheld_reason?: string;
}

export interface CanonicalRecord {
  issue_type: string;
  problem_summary: string;
  requested_outcome: string;
  identifiers: Record<string, string | number | boolean>;
  entities: string[];
  timeline: string[];
}

export interface OrgPlanItem {
  org_slug: string;
  org_name: string;
  domain: string;
  pack_id: string;
  ticket_type: string;
  wave: number;
  execution_mode: 'parallel' | 'dependent';
  depends_on: Array<{ org: string; need: string; as: string }>;
  match_reasons: string[];
  sla: {
    first_response_hours: number;
    resolution_hours: number;
    escalate_to: string;
    escalation_authority?: string;
  };
  channels: Array<{ type: string; priority: number; address?: string }>;
}

export interface TicketDraft {
  id: string;
  case_id: string;
  org_slug: string;
  ticket_type: string;
  wave: number;
  depends_on: Array<{ org: string; need: string; as: string }>;
  payload: Record<string, unknown>;
  allowed_evidence: EvidenceItem[];
  withheld_evidence: EvidenceItem[];
  selected_evidence: string[];
  schema_valid: boolean;
  validation_errors: string[];
  delegation_statement: string;
  included: boolean;
  updated_at: string;
}

export interface DispatchedTicket {
  id: string;
  case_id: string;
  draft_id: string;
  org_slug: string;
  org_name: string;
  channel_type: string;
  external_ref: string | null;
  raw_status: string;
  normalized_status: NormalizedStatus;
  payload: Record<string, unknown>;
  attached_evidence: EvidenceItem[];
  withheld_evidence?: EvidenceItem[];
  first_response_due: string;
  resolution_due: string;
  sla_breached: boolean;
  dispatched_at: string | null;
  updated_at: string;
}

export interface QuestionItem {
  id: string;
  case_id: string;
  ticket_id: string;
  org_slug: string;
  org_name: string;
  prompt_text: string;
  answer_text: string | null;
  status: 'open' | 'answered';
  created_at: string;
  answered_at: string | null;
}

export interface EscalationItem {
  id: string;
  case_id: string;
  ticket_id: string;
  org_slug: string;
  escalate_to: string;
  reason: string;
  draft_payload: Record<string, unknown>;
  status: 'draft' | 'approved_dispatched';
  created_at: string;
  approved_at: string | null;
}

export interface LedgerEntry {
  seq: number;
  case_id: string;
  timestamp: string;
  event_type: string;
  actor: string;
  payload: Record<string, unknown>;
  payload_hash: string;
  prev_hash: string;
  event_hash: string;
  tampered_overlay?: boolean;
}

export interface LedgerVerification {
  valid: boolean;
  checked_count: number;
  broken_at_seq: number | null;
  failure_reason: string | null;
  tail_hash: string;
  tamper_active?: boolean;
}

export interface CaseDetail {
  id: string;
  pack_id: string;
  language: string;
  authorizing_user: string;
  raw_text: string;
  masked_text: string;
  pii_report: PiiReportEntry[];
  canonical: CanonicalRecord;
  field_provenance: Record<string, string>;
  user_confirmed: boolean;
  status: string;
  org_plan: OrgPlanItem[];
  evidence: EvidenceItem[];
  drafts: TicketDraft[];
  tickets: DispatchedTicket[];
  questions: QuestionItem[];
  escalations: EscalationItem[];
  consent: {
    id: string;
    authorizing_user: string;
    relay_permitted: boolean;
    delegation_statement: string;
    draft_bundle_hash: string;
    approved_at: string;
  } | null;
  ledger: LedgerEntry[];
  ledger_verification: LedgerVerification;
  ai_mode: string;
  created_at: string;
  updated_at: string;
}

export interface ScenarioFixture {
  id: string;
  title: string;
  subtitle: string;
  pack_id: string;
  authorizing_user: string;
  texts: Record<'en' | 'mr' | 'hi', string>;
  cached_extraction: CanonicalRecord;
  sample_attachments: Array<{
    filename: string;
    category: string;
    mime_type: string;
    size_bytes: number;
    preview_note: string;
  }>;
}

export interface OrgProfileItem {
  slug: string;
  pack_id: string;
  name: string;
  domain: string;
  is_builtin: boolean;
  active: boolean;
  profile: Record<string, any>;
  schema: Record<string, any>;
}

export interface OutboundLogItem {
  id: string;
  case_id: string;
  ticket_id: string;
  org_slug: string;
  channel_type: string;
  recipient: string;
  subject: string;
  body_html: string;
  body_json: string;
  pdf_path: string | null;
  receiver_token: string | null;
  token_expires_at: string | null;
  created_at: string;
}

export interface TelemetryResponse {
  privacy_guarantee: string;
  k_threshold: number;
  pii_exposed: boolean;
  buckets: Array<{
    bucket_id: string;
    org_category: string;
    domain: string;
    region_cluster: string;
    case_count: number;
    suppressed: boolean;
    suppression_note: string | null;
    avg_first_response_hours: number | null;
    avg_resolution_hours: number | null;
    sla_breach_rate_pct: number | null;
    top_friction_driver: string;
  }>;
}
