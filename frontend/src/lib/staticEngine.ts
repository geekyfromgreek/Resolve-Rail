import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { jsPDF } from 'jspdf';

import scenariosData from '@protocol/fixtures/scenarios.json';
import telemetrySeed from '@protocol/fixtures/telemetry_seed.json';
import metaSchema from '@protocol/profile_metaschema.json';
import payeasyOrg from '@protocol/orgs/payeasy.json';
import northfieldOrg from '@protocol/orgs/northfield_bank.json';
import cyberOrg from '@protocol/orgs/cyber_intake.json';
import hospitalOrg from '@protocol/orgs/city_care_hospital.json';
import tpaOrg from '@protocol/orgs/medlink_tpa.json';
import insurerOrg from '@protocol/orgs/shield_health_insurer.json';

import payeasySchema from '@protocol/schemas/payeasy.upi_dispute.v1.json';
import northfieldSchema from '@protocol/schemas/bank.upi_fraud_dispute.v1.json';
import cyberSchema from '@protocol/schemas/ncrp.cyber_fraud_intake.v1.json';
import hospitalSchema from '@protocol/schemas/hospital.cashless_claim.v1.json';
import tpaSchema from '@protocol/schemas/tpa.cashless_preauth.v1.json';
import insurerSchema from '@protocol/schemas/insurer.claim_settlement.v1.json';

import parcelPack from '@protocol/external_packs/parcel_courier_pack.json';
import telecomPack from '@protocol/external_packs/telecom_billing_pack.json';

import type {
  CanonicalRecord,
  CaseDetail,
  DispatchedTicket,
  EvidenceItem,
  LedgerEntry,
  LedgerVerification,
  OrgPlanItem,
  OrgProfileItem,
  OutboundLogItem,
  PiiReportEntry,
  ScenarioFixture,
  TelemetryResponse,
  TicketDraft,
} from '../types';

const STORAGE_KEY = 'resolverail_static_store_v1';
const GENESIS_HASH = '0'.repeat(64);
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

interface StoreState {
  cases: Record<string, CaseDetail>;
  snapshots: Record<string, Record<string, { profile: any; schema: any }>>;
  orgs: OrgProfileItem[];
  outbound: OutboundLogItem[];
  tamperBackup: Record<string, { seq: number; originalPayload: Record<string, unknown> }>;
  seqCounter: number;
}

const BUILTIN_ORGS: OrgProfileItem[] = [
  { slug: payeasyOrg.slug, pack_id: payeasyOrg.pack_id, name: payeasyOrg.name, domain: payeasyOrg.domain, is_builtin: true, active: true, profile: payeasyOrg, schema: payeasySchema },
  { slug: northfieldOrg.slug, pack_id: northfieldOrg.pack_id, name: northfieldOrg.name, domain: northfieldOrg.domain, is_builtin: true, active: true, profile: northfieldOrg, schema: northfieldSchema },
  { slug: cyberOrg.slug, pack_id: cyberOrg.pack_id, name: cyberOrg.name, domain: cyberOrg.domain, is_builtin: true, active: true, profile: cyberOrg, schema: cyberSchema },
  { slug: hospitalOrg.slug, pack_id: hospitalOrg.pack_id, name: hospitalOrg.name, domain: hospitalOrg.domain, is_builtin: true, active: true, profile: hospitalOrg, schema: hospitalSchema },
  { slug: tpaOrg.slug, pack_id: tpaOrg.pack_id, name: tpaOrg.name, domain: tpaOrg.domain, is_builtin: true, active: true, profile: tpaOrg, schema: tpaSchema },
  { slug: insurerOrg.slug, pack_id: insurerOrg.pack_id, name: insurerOrg.name, domain: insurerOrg.domain, is_builtin: true, active: true, profile: insurerOrg, schema: insurerSchema },
];

const EXTERNAL_PACKS = [parcelPack, telecomPack];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scrubPayloadValues(obj: unknown): any {
  if (Array.isArray(obj)) return obj.map(scrubPayloadValues);
  if (obj && typeof obj === 'object') {
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, scrubPayloadValues(v)]));
  }
  if (typeof obj !== 'string') return obj;
  return obj
    .replace(/\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g, 'AADHAAR-REDACTED')
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, (val) => `PAN-XXXXX${val.slice(5)}`)
    .replace(/((?:account|acct|khate|khata|a\/c)\s*(?:no\.?|number|#)?\s*[:#-]?\s*)(\d{9,18})\b/gi, (_, pfx, acct) => `${pfx}ACCT-LAST4-${String(acct).slice(-4)}`)
    .replace(/(?:(?:\+?91|0)[\s-]?)?\b([6-9]\d{4}[\s-]?\d{5})\b/g, (_, ph) => `+91-XXXXXX${String(ph).replace(/\D/g, '').slice(-4)}`);
}

function assertSafeSchema(schema: unknown, depth = 0): void {
  if (depth > 8) throw new Error('JSON Schema exceeds maximum nesting depth.');
  if (depth === 0 && JSON.stringify(schema).length > 32768) {
    throw new Error('JSON Schema exceeds maximum byte size.');
  }
  if (Array.isArray(schema)) {
    schema.forEach((item) => assertSafeSchema(item, depth + 1));
    return;
  }
  if (schema && typeof schema === 'object') {
    const obj = schema as Record<string, unknown>;
    if (typeof obj.$ref === 'string' && !obj.$ref.startsWith('#')) {
      throw new Error(`External $ref is prohibited for security: ${obj.$ref}`);
    }
    if (typeof obj.pattern === 'string' && obj.pattern.length > 160) {
      throw new Error('Regex pattern inside schema exceeds maximum length.');
    }
    Object.values(obj).forEach((v) => assertSafeSchema(v, depth + 1));
  }
}

function inferCategoryFromFilename(filename: string): string {
  const low = filename.toLowerCase();
  if (low.includes('aadhaar') || low.includes('aadhar')) return 'full_aadhaar';
  if (low.includes('pan')) return 'pan_card';
  if (low.includes('statement') || low.includes('bank')) return 'statement_extract';
  if (low.includes('chat') || low.includes('whatsapp')) return 'merchant_chat';
  if (low.includes('discharge')) return 'discharge_summary';
  if (low.includes('bill')) return 'hospital_bill';
  if (low.includes('preauth')) return 'preauth_form';
  if (low.includes('policy')) return 'policy_schedule';
  if (low.includes('unbox') || low.includes('damage')) return 'unboxing_photo';
  if (low.includes('label') || low.includes('awb')) return 'packaging_label_photo';
  if (low.includes('invoice')) return 'tax_invoice';
  if (low.includes('timeline')) return 'forensic_timeline';
  return 'payment_screenshot';
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

function uid(prefix: string): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

function canonicalStringify(val: unknown): string {
  if (Array.isArray(val)) {
    return `[${val.map(canonicalStringify).join(',')}]`;
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(val);
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function loadStore(): StoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && parsed.orgs) return parsed;
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    cases: {},
    snapshots: {},
    orgs: structuredClone(BUILTIN_ORGS),
    outbound: [],
    tamperBackup: {},
    seqCounter: 0,
  };
}

function saveStore(store: StoreState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

async function appendLedger(
  store: StoreState,
  caseObj: CaseDetail,
  eventType: string,
  actor: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const prevHash = caseObj.ledger.length > 0 ? caseObj.ledger[caseObj.ledger.length - 1].event_hash : GENESIS_HASH;
  store.seqCounter += 1;
  const seq = store.seqCounter;
  const timestamp = nowIso();
  const payloadHash = await sha256Hex(canonicalStringify(payload));
  const eventHash = await sha256Hex(`${prevHash}|${caseObj.id}|${seq}|${timestamp}|${eventType}|${actor}|${payloadHash}`);
  const entry: LedgerEntry = {
    seq,
    case_id: caseObj.id,
    timestamp,
    event_type: eventType,
    actor,
    payload,
    payload_hash: payloadHash,
    prev_hash: prevHash,
    event_hash: eventHash,
  };
  caseObj.ledger.push(entry);
  caseObj.ledger_verification = await verifyLedger(caseObj);
}

async function verifyLedger(caseObj: CaseDetail): Promise<LedgerVerification> {
  const entries = caseObj.ledger;
  if (entries.length === 0) {
    return { valid: true, checked_count: 0, broken_at_seq: null, failure_reason: null, tail_hash: GENESIS_HASH };
  }
  let expectedPrev = GENESIS_HASH;
  let prevSeq = -1;
  for (const e of entries) {
    if (e.seq <= prevSeq) {
      return { valid: false, checked_count: entries.length, broken_at_seq: e.seq, failure_reason: 'Non-monotonic sequence index.', tail_hash: entries[entries.length - 1].event_hash };
    }
    prevSeq = e.seq;
    if (e.prev_hash !== expectedPrev) {
      return { valid: false, checked_count: entries.length, broken_at_seq: e.seq, failure_reason: 'prev_hash mismatch against previous link.', tail_hash: entries[entries.length - 1].event_hash };
    }
    const ph = await sha256Hex(canonicalStringify(e.payload));
    if (ph !== e.payload_hash) {
      return { valid: false, checked_count: entries.length, broken_at_seq: e.seq, failure_reason: `Payload SHA-256 mismatch at seq #${e.seq}: stored record was altered after logging.`, tail_hash: entries[entries.length - 1].event_hash, tamper_active: true };
    }
    const eh = await sha256Hex(`${e.prev_hash}|${e.case_id}|${e.seq}|${e.timestamp}|${e.event_type}|${e.actor}|${ph}`);
    if (eh !== e.event_hash) {
      return { valid: false, checked_count: entries.length, broken_at_seq: e.seq, failure_reason: `event_hash mismatch at seq #${e.seq}.`, tail_hash: entries[entries.length - 1].event_hash };
    }
    expectedPrev = e.event_hash;
  }
  return { valid: true, checked_count: entries.length, broken_at_seq: null, failure_reason: null, tail_hash: expectedPrev, tamper_active: false };
}

function maskAndExtract(rawText: string, scenarioId?: string) {
  const identifiers: Record<string, string | number> = {};
  const provenance: Record<string, string> = {};

  const rrnM = rawText.match(/\b(?:rrn|utr|ref(?:erence)?)\s*[:#-]?\s*(\d{12})\b/i);
  if (rrnM) {
    identifiers.rrn = rrnM[1];
    provenance['identifiers.rrn'] = 'deterministic_regex';
  }
  const txnM = rawText.match(/\b(?:txn\s*id|transaction\s*id|upi\s*id)\s*[:#-]?\s*([A-Z0-9]{8,36})\b/i);
  if (txnM) {
    identifiers.upi_txn_id = txnM[1];
    provenance['identifiers.upi_txn_id'] = 'deterministic_regex';
  }
  const vpas = rawText.match(/\b([a-zA-Z0-9._-]+@[a-zA-Z]{2,}[a-zA-Z0-9.-]*)\b/g);
  if (vpas && vpas.length > 0) {
    const suspect = vpas.find((v) => !v.toLowerCase().includes('payeasy')) || vpas[0];
    const payer = vpas.find((v) => v !== suspect) || 'user@payeasy';
    identifiers.vpa = suspect;
    identifiers.payer_vpa = payer;
    provenance['identifiers.vpa'] = 'deterministic_regex';
  }
  const amtM = rawText.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i);
  if (amtM) {
    identifiers.amount_inr = Number(amtM[1].replace(/,/g, ''));
    provenance['identifiers.amount_inr'] = 'deterministic_regex';
  }
  const acctM = rawText.match(/(?:account|acct|khate|khata|a\/c)\s*(?:no\.?|number|ending|#)?\s*[:#-]?\s*(\d{4,18})\b/i);
  if (acctM) {
    identifiers.account_last4 = acctM[1].slice(-4);
    provenance['identifiers.account_last4'] = 'deterministic_regex';
  }
  const uhidM = rawText.match(/\buhid\s*[:#-]?\s*([A-Z0-9-]{4,24})\b/i);
  if (uhidM) identifiers.uhid = uhidM[1];
  const claimM = rawText.match(/\bclaim\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{5,28})\b/i);
  if (claimM) identifiers.claim_id = claimM[1];
  const policyM = rawText.match(/\bpolicy\s*(?:no|number)?\s*[:#-]?\s*([A-Z0-9-]{5,28})\b/i);
  if (policyM) identifiers.policy_number = policyM[1];
  const orderM = rawText.match(/\border\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b/i);
  if (orderM) identifiers.order_id = orderM[1];
  const trackM = rawText.match(/\b(?:tracking\s*(?:id|no)?|awb)\s*[:#-]?\s*([A-Z0-9-]{5,28})\b/i);
  if (trackM) identifiers.tracking_id = trackM[1];
  const invM = rawText.match(/\binvoice\s*(?:no|number)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b/i);
  if (invM) identifiers.invoice_number = invM[1];
  const subM = rawText.match(/\bsubscriber\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b/i);
  if (subM) identifiers.subscriber_id = subM[1];
  const skuM = rawText.match(/\bsku\s*[:#-]?\s*([A-Z0-9-]{4,28})\b/i);
  if (skuM) identifiers.item_sku = skuM[1];
  const dtM = rawText.match(/\b(20\d{2}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?)?)\b/);
  if (dtM) {
    identifiers.txn_timestamp = dtM[1];
    if (identifiers.uhid) identifiers.admission_date = dtM[1].slice(0, 10);
  }

  let masked = rawText;
  const piiReport: PiiReportEntry[] = [];
  masked = masked.replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, (val) => {
    const token = `PAN-XXXXX${val.slice(5)}`;
    piiReport.push({ field: 'pan_card', redacted_source: `*****${val.slice(5)}`, masked_token: token, rule_applied: 'PAN masked before extraction boundary' });
    return token;
  });
  masked = masked.replace(/(?:aadhaar|aadhar|uid)\s*(?:no\.?|number|#)?\s*[:#-]?\s*(\d{4}[\s-]?\d{4}[\s-]?\d{4})\b/gi, (full, grp) => {
    const digits = String(grp).replace(/\D/g, '');
    if (identifiers.rrn && digits === identifiers.rrn) return full;
    const token = `AADHAAR-XXXX-XXXX-${digits.slice(-4)}`;
    piiReport.push({ field: 'full_aadhaar', redacted_source: `XXXX-XXXX-${digits.slice(-4)}`, masked_token: token, rule_applied: 'Aadhaar UID redacted' });
    return `Aadhaar ${token}`;
  });
  masked = masked.replace(/\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g, (full) => {
    const digits = full.replace(/\D/g, '');
    const token = `AADHAAR-XXXX-XXXX-${digits.slice(-4)}`;
    piiReport.push({ field: 'full_aadhaar', redacted_source: `XXXX-XXXX-${digits.slice(-4)}`, masked_token: token, rule_applied: 'Spaced 12-digit UID redacted' });
    return token;
  });
  masked = masked.replace(/((?:account|acct|khate|khata|a\/c)\s*(?:no\.?|number|#)?\s*[:#-]?\s*)(\d{9,18})\b/gi, (full, pfx, acct) => {
    if (identifiers.rrn && acct === identifiers.rrn) return full;
    const last4 = String(acct).slice(-4);
    const token = `ACCT-LAST4-${last4}`;
    piiReport.push({ field: 'full_account_number', redacted_source: `****${last4}`, masked_token: token, rule_applied: 'Full bank account collapsed to trailing 4 digits' });
    return `${pfx}${token}`;
  });
  masked = masked.replace(/(?:\+91[\s-]?)?\b([6-9]\d{9})\b/g, (_, phone) => {
    const last4 = String(phone).slice(-4);
    const token = `+91-XXXXXX${last4}`;
    piiReport.push({ field: 'phone_number', redacted_source: `XXXXXX${last4}`, masked_token: token, rule_applied: 'Mobile number masked to last 4 digits' });
    return token;
  });

  const scenarios = scenariosData.scenarios as unknown as ScenarioFixture[];
  const norm = rawText.replace(/\s+/g, ' ').trim().toLowerCase();
  const matched = scenarios.find((sc) =>
    (scenarioId && sc.id === scenarioId) ||
    Object.values(sc.texts).some((t) => t.replace(/\s+/g, ' ').trim().toLowerCase() === norm),
  );

  let canonical: CanonicalRecord;
  if (matched) {
    canonical = {
      ...structuredClone(matched.cached_extraction),
      identifiers: { ...matched.cached_extraction.identifiers, ...identifiers },
    };
    provenance.issue_type = 'ai_derived';
    provenance.problem_summary = 'ai_derived';
    provenance.requested_outcome = 'ai_derived';
  } else {
    const low = rawText.toLowerCase();
    let issueType = 'upi_debited_not_credited';
    if (low.includes('cashless') || low.includes('hospital') || identifiers.uhid) issueType = 'cashless_claim_hold';
    else if (low.includes('parcel') || low.includes('courier') || identifiers.tracking_id) issueType = 'damaged_parcel';
    else if (low.includes('roaming') || low.includes('billing') || identifiers.invoice_number) issueType = 'billing_dispute';
    else if (low.includes('scam') || low.includes('fraud') || low.includes('fasavnuk') || low.includes('farzi')) issueType = 'scam_transfer';

    if (!identifiers.txn_timestamp) identifiers.txn_timestamp = nowIso();
    if (!identifiers.amount_inr) identifiers.amount_inr = 1000;
    canonical = {
      issue_type: issueType,
      problem_summary: masked.slice(0, 450),
      requested_outcome: `Investigate and resolve ${issueType.replace(/_/g, ' ')} across matched organizations.`,
      identifiers,
      entities: [],
      timeline: [`${nowIso()}: Citizen intake submitted.`],
    };
    provenance.issue_type = 'ai_derived';
    provenance.problem_summary = 'ai_derived';
    provenance.requested_outcome = 'ai_derived';
  }
  return { maskedText: masked, piiReport, canonical, provenance };
}

function validateSchema(payload: Record<string, unknown>, schemaObj: any, deferredFields: string[], phase: 'pre_dispatch' | 'strict') {
  const effective = structuredClone(schemaObj);
  let targetPayload = { ...payload };
  if (phase === 'pre_dispatch' && deferredFields.length > 0) {
    effective.required = (effective.required || []).filter((r: string) => !deferredFields.includes(r));
    for (const df of deferredFields) {
      if (targetPayload[df] === undefined || targetPayload[df] === null || targetPayload[df] === '') {
        delete targetPayload[df];
      }
    }
  }
  const validate = ajv.compile(effective);
  const valid = Boolean(validate(targetPayload));
  const errors = (validate.errors || []).map((e) => `${e.instancePath || 'root'}: ${e.message}`);
  return { valid, errors };
}

function filterEvidence(evidence: EvidenceItem[], policy: { allow: string[]; deny: string[] }) {
  const allow = new Set(policy.allow || []);
  const deny = new Set(policy.deny || []);
  const allowed: EvidenceItem[] = [];
  const withheld: EvidenceItem[] = [];
  for (const item of evidence) {
    if (allow.has(item.category) && !deny.has(item.category)) {
      allowed.push(item);
    } else {
      withheld.push({
        ...item,
        withheld_reason: deny.has(item.category)
          ? `Explicitly denied by org policy (${item.category})`
          : `Not in org allow-list (${item.category})`,
      });
    }
  }
  return { allowed, withheld };
}

function resolveMapping(profile: any, canonical: CanonicalRecord, injected: Record<string, string> = {}): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  const mapping = profile.field_mapping || {};
  const root: Record<string, any> = { canonical, injected };
  for (const [target, spec] of Object.entries<any>(mapping)) {
    const src: string = spec.source || '';
    if (src.startsWith('injected.')) {
      const k = src.slice('injected.'.length);
      if (injected[k]) payload[target] = injected[k];
      continue;
    }
    if (src === 'literal') {
      if (spec.default !== undefined) payload[target] = spec.default;
      continue;
    }
    let curr: any = root;
    for (const part of src.split('.')) {
      curr = curr && typeof curr === 'object' ? curr[part] : undefined;
    }
    if ((curr === undefined || curr === null) && spec.default !== undefined) curr = spec.default;
    if (curr !== undefined && curr !== null) payload[target] = curr;
  }
  return payload;
}

export const staticEngine = {
  listScenarios(): { scenarios: ScenarioFixture[]; use_cached_ai: boolean } {
    return { scenarios: scenariosData.scenarios as unknown as ScenarioFixture[], use_cached_ai: true };
  },

  async createCase(form: {
    raw_text: string;
    language: string;
    authorizing_user: string;
    scenario_id?: string;
    pack_id?: string;
    sample_attachments?: ScenarioFixture['sample_attachments'];
    files?: File[];
  }): Promise<CaseDetail> {
    const store = loadStore();
    const caseId = uid('case');
    const now = nowIso();
    const { maskedText, piiReport, canonical, provenance } = maskAndExtract(form.raw_text, form.scenario_id);

    const evidence: EvidenceItem[] = [];
    for (const att of form.sample_attachments || []) {
      const evId = uid('ev');
      const digest = await sha256Hex(`${att.filename}|${att.category}|${att.preview_note}`);
      evidence.push({
        id: evId,
        case_id: caseId,
        filename: att.filename,
        category: att.category,
        mime_type: att.mime_type,
        size_bytes: att.size_bytes,
        sha256: digest,
        storage_path: `fixture://${evId}`,
        preview_note: att.preview_note,
        created_at: now,
      });
    }
    for (const f of form.files || []) {
      const evId = uid('ev');
      const buf = await f.arrayBuffer();
      const digestArr = await crypto.subtle.digest('SHA-256', buf);
      const digest = Array.from(new Uint8Array(digestArr), (b) => b.toString(16).padStart(2, '0')).join('');
      evidence.push({
        id: evId,
        case_id: caseId,
        filename: f.name,
        category: inferCategoryFromFilename(f.name),
        mime_type: f.type || 'application/octet-stream',
        size_bytes: f.size,
        sha256: digest,
        storage_path: `browser://${evId}`,
        preview_note: `Uploaded file (${f.size} bytes)`,
        created_at: now,
      });
    }

    const caseObj: CaseDetail = {
      id: caseId,
      pack_id: form.pack_id || 'fintech_upi',
      language: form.language || 'en',
      authorizing_user: form.authorizing_user || 'Aarav Deshmukh',
      raw_text: '[REDACTED_AT_BOUNDARY]',
      masked_text: maskedText,
      pii_report: piiReport,
      canonical,
      field_provenance: provenance,
      user_confirmed: false,
      status: 'COMPILED',
      org_plan: [],
      evidence,
      drafts: [],
      tickets: [],
      questions: [],
      escalations: [],
      consent: null,
      ledger: [],
      ledger_verification: { valid: true, checked_count: 0, broken_at_seq: null, failure_reason: null, tail_hash: GENESIS_HASH },
      ai_mode: 'cached_fixture',
      created_at: now,
      updated_at: now,
    };

    await appendLedger(store, caseObj, 'CASE_SUBMITTED', caseObj.authorizing_user, {
      language: caseObj.language,
      evidence_sha256s: evidence.map((e) => ({ filename: e.filename, sha256: e.sha256 })),
    });
    await appendLedger(store, caseObj, 'CASE_COMPILED', 'compiler', {
      ai_mode: 'cached_fixture',
      pii_rules_triggered: piiReport.map((r) => r.field),
      issue_type: canonical.issue_type,
    });

    store.cases[caseId] = caseObj;
    saveStore(store);
    return structuredClone(caseObj);
  },

  getCase(caseId: string): CaseDetail {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    return structuredClone(c);
  },

  async confirmAndPlan(caseId: string, canonical: CanonicalRecord, authorizingUser?: string): Promise<CaseDetail> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    c.canonical = canonical;
    if (authorizingUser) c.authorizing_user = authorizingUser;
    c.user_confirmed = true;
    c.status = 'CONFIRMED';
    await appendLedger(store, c, 'CASE_CONFIRMED', c.authorizing_user, {
      issue_type: canonical.issue_type,
      identifiers: Object.keys(canonical.identifiers || {}),
    });

    const matched: Array<{ item: OrgProfileItem; reasons: string[] }> = [];
    for (const org of store.orgs.filter((o) => o.active)) {
      const trig = org.profile.triggers || {};
      if (!(trig.issue_types || []).includes(canonical.issue_type)) continue;
      const keys = (trig.identifiers || []).filter((k: string) => Boolean(canonical.identifiers?.[k]));
      if (keys.length === 0) continue;
      matched.push({
        item: org,
        reasons: [`Issue type '${canonical.issue_type}' matches profile trigger`, `Detected identifiers: ${keys.join(', ')}`],
      });
    }

    const bySlug = Object.fromEntries(matched.map((m) => [m.item.slug, m]));
    const inDeg: Record<string, number> = {};
    const children: Record<string, string[]> = {};
    const waves: Record<string, number> = {};
    for (const slug of Object.keys(bySlug)) {
      inDeg[slug] = 0;
      children[slug] = [];
      waves[slug] = 1;
    }
    for (const slug of Object.keys(bySlug)) {
      for (const dep of bySlug[slug].item.profile.depends_on || []) {
        if (bySlug[dep.org]) {
          children[dep.org].push(slug);
          inDeg[slug] += 1;
        }
      }
    }
    const q = Object.keys(inDeg).filter((s) => inDeg[s] === 0);
    const ordered: string[] = [];
    while (q.length > 0) {
      const curr = q.shift()!;
      ordered.push(curr);
      for (const nxt of children[curr]) {
        waves[nxt] = Math.max(waves[nxt], waves[curr] + 1);
        inDeg[nxt] -= 1;
        if (inDeg[nxt] === 0) q.push(nxt);
      }
    }

    if (ordered.length !== Object.keys(bySlug).length) {
      throw new Error('Circular dependency detected in matched Org Profiles.');
    }

    const plan: OrgPlanItem[] = [];
    const snap: Record<string, { profile: any; schema: any }> = {};
    for (const slug of ordered) {
      const m = bySlug[slug];
      const prof = m.item.profile;
      const deps = (prof.depends_on || []).filter((d: any) => Boolean(bySlug[d.org]));
      plan.push({
        org_slug: slug,
        org_name: prof.name,
        domain: prof.domain,
        pack_id: prof.pack_id,
        ticket_type: prof.ticket_type,
        wave: waves[slug],
        execution_mode: waves[slug] === 1 ? 'parallel' : 'dependent',
        depends_on: deps,
        match_reasons: m.reasons,
        sla: prof.sla,
        channels: prof.channels,
      });
      snap[slug] = { profile: structuredClone(prof), schema: structuredClone(m.item.schema) };
    }
    c.org_plan = plan;
    c.status = 'ROUTED';
    c.updated_at = nowIso();
    store.snapshots[caseId] = snap;
    await appendLedger(store, c, 'ORG_PLAN_COMPUTED', 'router', { orgs: plan.map((p) => ({ slug: p.org_slug, wave: p.wave })) });
    saveStore(store);
    return structuredClone(c);
  },

  async composeDrafts(caseId: string): Promise<CaseDetail> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    const snap = store.snapshots[caseId] || {};
    const drafts: TicketDraft[] = [];
    for (const step of c.org_plan) {
      const entry = snap[step.org_slug];
      if (!entry) continue;
      const { profile, schema } = entry;
      const payload = resolveMapping(profile, c.canonical);
      const { allowed, withheld } = filterEvidence(c.evidence, profile.evidence_policy);
      const { valid, errors } = validateSchema(payload, schema, profile.deferred_fields || [], 'pre_dispatch');
      drafts.push({
        id: uid('drf'),
        case_id: caseId,
        org_slug: step.org_slug,
        ticket_type: profile.ticket_type,
        wave: step.wave,
        depends_on: step.depends_on,
        payload,
        allowed_evidence: allowed,
        withheld_evidence: withheld,
        selected_evidence: allowed.map((e) => e.id),
        schema_valid: valid,
        validation_errors: errors,
        delegation_statement: `Authorized by ${c.authorizing_user} via ResolveRail Consent Gate to submit schema-validated packet (${profile.ticket_type}) to ${profile.name} using approved evidence only. No user credentials or portal passwords are stored or used.`,
        included: true,
        updated_at: nowIso(),
      });
    }
    c.drafts = drafts;
    c.status = 'COMPOSED';
    c.updated_at = nowIso();
    await appendLedger(store, c, 'DRAFTS_COMPOSED', 'composer', {
      drafts: drafts.map((d) => ({ org_slug: d.org_slug, schema_valid: d.schema_valid })),
    });
    saveStore(store);
    return structuredClone(c);
  },

  patchDraft(draftId: string, patch: { payload?: Record<string, unknown>; selected_evidence?: string[]; included?: boolean }): CaseDetail {
    const store = loadStore();
    const c = Object.values(store.cases).find((cs) => cs.drafts.some((d) => d.id === draftId));
    if (!c) throw new Error('Draft not found.');
    const draft = c.drafts.find((d) => d.id === draftId)!;
    const snap = store.snapshots[c.id][draft.org_slug];
    if (patch.payload) draft.payload = scrubPayloadValues(patch.payload);
    if (patch.selected_evidence) {
      const allowedIds = new Set(draft.allowed_evidence.map((e) => e.id));
      for (const sid of patch.selected_evidence) {
        if (!allowedIds.has(sid)) throw new Error('Evidence item is withheld by organization policy.');
      }
      draft.selected_evidence = patch.selected_evidence;
    }
    if (patch.included !== undefined) draft.included = patch.included;
    const { valid, errors } = validateSchema(draft.payload, snap.schema, snap.profile.deferred_fields || [], 'pre_dispatch');
    draft.schema_valid = valid;
    draft.validation_errors = errors;
    draft.updated_at = nowIso();
    saveStore(store);
    return structuredClone(c);
  },

  async dispatchCase(caseId: string, authorizingUser: string, relayPermitted: boolean): Promise<CaseDetail> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    const included = c.drafts.filter((d) => d.included);
    if (included.length === 0) throw new Error('At least one organization draft must be included.');
    const includedSlugs = new Set(included.map((d) => d.org_slug));
    for (const d of included) {
      if (!d.schema_valid) throw new Error(`Schema gate blocked ${d.org_slug}: ${d.validation_errors.join('; ')}`);
      for (const dep of d.depends_on) {
        if (!includedSlugs.has(dep.org)) throw new Error(`Dependency closure requires ${dep.org} for ${d.org_slug}.`);
      }
    }

    const bundleHash = await sha256Hex(canonicalStringify({ drafts: included.map((d) => d.id), relayPermitted, authorizingUser }));
    c.authorizing_user = authorizingUser;
    c.consent = {
      id: uid('cons'),
      authorizing_user: authorizingUser,
      relay_permitted: relayPermitted,
      delegation_statement: `Approved ${included.length} organization tickets under Consent Gate.`,
      draft_bundle_hash: bundleHash,
      approved_at: nowIso(),
    };
    c.status = 'APPROVED';
    await appendLedger(store, c, 'CONSENT_APPROVED', authorizingUser, { included_orgs: included.map((d) => d.org_slug), draft_bundle_hash: bundleHash });

    const snap = store.snapshots[caseId];
    const parentRefs: Record<string, string> = {};
    const tickets: DispatchedTicket[] = [];
    const waves = Array.from(new Set(included.map((d) => d.wave))).sort((a, b) => a - b);

    for (const wave of waves) {
      for (const d of included.filter((x) => x.wave === wave)) {
        const { profile, schema } = snap[d.org_slug];
        const payload: Record<string, unknown> = { ...d.payload };
        const missingParents: string[] = [];
        for (const dep of d.depends_on) {
          if (!relayPermitted) {
            missingParents.push(`${dep.org} (relay disabled)`);
          } else if (!parentRefs[dep.org]) {
            missingParents.push(dep.org);
          } else {
            payload[dep.as] = parentRefs[dep.org];
          }
        }
        if (missingParents.length > 0) {
          throw new Error(`Dependent ticket '${d.org_slug}' requires cross-org reference relay from ${missingParents.join(', ')}.`);
        }
        const strict = validateSchema(payload, schema, [], 'strict');
        if (!strict.valid) throw new Error(`Strict post-injection schema failed for ${d.org_slug}: ${strict.errors.join('; ')}`);

        const prefix = profile.id_prefix || d.org_slug.slice(0, 4).toUpperCase();
        const extRef = `${prefix}-${1000 + Math.floor(Math.random() * 8999)}`;
        parentRefs[d.org_slug] = extRef;
        const statusMap = profile.status_map || {};
        const rawStatus = Object.keys(statusMap)[0] || 'SUBMITTED';
        const normStatus = (statusMap[rawStatus] || 'submitted') as DispatchedTicket['normalized_status'];
        const selSet = new Set(d.selected_evidence);
        const attached = d.allowed_evidence.filter((e) => selSet.has(e.id));
        const tId = uid('tkt');
        const now = nowIso();
        const firstDue = new Date(Date.now() + (profile.sla?.first_response_hours || 24) * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00');
        const resDue = new Date(Date.now() + (profile.sla?.resolution_hours || 72) * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00');

        tickets.push({
          id: tId,
          case_id: caseId,
          draft_id: d.id,
          org_slug: d.org_slug,
          org_name: profile.name,
          channel_type: profile.channels?.[0]?.type || 'sandbox_api',
          external_ref: extRef,
          raw_status: rawStatus,
          normalized_status: normStatus,
          payload,
          attached_evidence: attached,
          withheld_evidence: d.withheld_evidence,
          first_response_due: firstDue,
          resolution_due: resDue,
          sla_breached: false,
          dispatched_at: now,
          updated_at: now,
        });

        for (const ch of profile.channels || []) {
          if (ch.type === 'email') {
            store.outbound.unshift({
              id: uid('log'),
              case_id: caseId,
              ticket_id: tId,
              org_slug: d.org_slug,
              channel_type: 'email',
              recipient: ch.address || `support@${d.org_slug}.example`,
              subject: `[ResolveRail ${extRef}] ${profile.ticket_type} for Case ${caseId}`,
              body_html: `<h2>Ticket ${escapeHtml(extRef)}</h2><p>${escapeHtml(d.delegation_statement)}</p>`,
              body_json: JSON.stringify({ external_ref: extRef, payload, attached_evidence: attached.map((e) => e.filename) }, null, 2),
              pdf_path: `browser://org_dispatch_${d.org_slug}.pdf`,
              receiver_token: null,
              token_expires_at: null,
              created_at: now,
            });
          } else if (ch.type === 'secure_link') {
            const token = uid('tok');
            const url = `${window.location.origin}${window.location.pathname}#/receiver/${token}`;
            store.outbound.unshift({
              id: uid('log'),
              case_id: caseId,
              ticket_id: tId,
              org_slug: d.org_slug,
              channel_type: 'secure_link',
              recipient: profile.name,
              subject: `Secure Receiver Portal Link (${extRef})`,
              body_html: `<p>Zero-install link: <a href="${url}">${url}</a></p>`,
              body_json: JSON.stringify({ external_ref: extRef, receiver_token: token, url }, null, 2),
              pdf_path: null,
              receiver_token: token,
              token_expires_at: resDue,
              created_at: now,
            });
          }
        }

        await appendLedger(store, c, 'TICKET_DISPATCHED', 'dispatcher', {
          org_slug: d.org_slug,
          wave,
          external_ref: extRef,
          injected_parent_refs: Object.fromEntries(d.depends_on.map((dep) => [dep.as, payload[dep.as]])),
        });
      }
    }

    c.tickets = tickets;
    c.status = 'ACTIVE';
    c.updated_at = nowIso();
    saveStore(store);
    return structuredClone(c);
  },

  async sandboxAction(orgSlug: string, caseId: string, action: string, note = '', questionPrompt = ''): Promise<CaseDetail> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    const t = c.tickets.find((x) => x.org_slug === orgSlug);
    if (!t) throw new Error('Ticket not found for organization.');
    const prof = store.snapshots[caseId][orgSlug].profile;
    const mapAction: Record<string, DispatchedTicket['normalized_status']> = {
      acknowledge: 'acknowledged',
      in_progress: 'in_progress',
      request_info: 'needs_info',
      resolve: 'resolved',
      reject: 'rejected',
    };
    const norm = mapAction[action] || 'in_progress';
    const raw = Object.entries(prof.status_map || {}).find(([, v]) => v === norm)?.[0] || norm.toUpperCase();
    t.normalized_status = norm;
    t.raw_status = raw;
    t.updated_at = nowIso();
    await appendLedger(store, c, 'STATUS_SYNCED', prof.name, { ticket_id: t.id, external_ref: t.external_ref, raw_status: raw, normalized_status: norm, note });

    if (norm === 'needs_info') {
      const prompt = questionPrompt.trim() || `${prof.name} requires one confirmation: confirm whether the transaction or claim was initiated from your registered device.`;
      const qId = uid('q');
      c.questions.unshift({
        id: qId,
        case_id: caseId,
        ticket_id: t.id,
        org_slug: orgSlug,
        org_name: prof.name,
        prompt_text: prompt,
        answer_text: null,
        status: 'open',
        created_at: nowIso(),
        answered_at: null,
      });
      await appendLedger(store, c, 'QUESTION_CREATED', prof.name, { question_id: qId, prompt });
    }
    if (c.tickets.every((x) => x.normalized_status === 'resolved')) c.status = 'RESOLVED';
    saveStore(store);
    return structuredClone(c);
  },

  async answerQuestion(qId: string, answerText: string): Promise<CaseDetail> {
    const store = loadStore();
    const c = Object.values(store.cases).find((cs) => cs.questions.some((q) => q.id === qId));
    if (!c) throw new Error('Question not found.');
    const q = c.questions.find((x) => x.id === qId)!;
    q.answer_text = answerText;
    q.status = 'answered';
    q.answered_at = nowIso();
    const t = c.tickets.find((x) => x.id === q.ticket_id);
    if (t) {
      t.normalized_status = 'in_progress';
      t.updated_at = nowIso();
    }
    await appendLedger(store, c, 'ANSWER_RELAYED', 'citizen', { question_id: qId, target_org: q.org_slug });
    saveStore(store);
    return structuredClone(c);
  },

  async fastForwardSla(ticketId: string): Promise<CaseDetail> {
    const store = loadStore();
    const c = Object.values(store.cases).find((cs) => cs.tickets.some((t) => t.id === ticketId));
    if (!c) throw new Error('Ticket not found.');
    const t = c.tickets.find((x) => x.id === ticketId)!;
    const prof = store.snapshots[c.id][t.org_slug].profile;
    t.sla_breached = true;
    t.first_response_due = new Date(Date.now() - 7200 * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00');
    if (!c.escalations.some((e) => e.ticket_id === ticketId && e.status === 'draft')) {
      const escId = uid('esc');
      const reason = `First-response SLA (${prof.sla?.first_response_hours || 24}h) breached without resolution on ${t.external_ref}.`;
      c.escalations.unshift({
        id: escId,
        case_id: c.id,
        ticket_id: ticketId,
        org_slug: t.org_slug,
        escalate_to: prof.sla?.escalate_to || 'nodal_officer',
        reason,
        draft_payload: {
          escalation_authority: prof.sla?.escalation_authority || `${prof.name} Nodal Officer`,
          original_ticket_ref: t.external_ref,
          summary: reason,
          requested_action: 'Immediate supervisory review, freeze confirmation, and written turnaround timeline.',
        },
        status: 'draft',
        created_at: nowIso(),
        approved_at: null,
      });
      await appendLedger(store, c, 'SLA_BREACHED', 'sla_monitor', { ticket_id: ticketId, escalation_draft_id: escId });
    }
    saveStore(store);
    return structuredClone(c);
  },

  async approveEscalation(caseId: string, escId: string): Promise<CaseDetail> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    const esc = c.escalations.find((e) => e.id === escId);
    if (!esc) throw new Error('Escalation not found.');
    esc.status = 'approved_dispatched';
    esc.approved_at = nowIso();
    const t = c.tickets.find((x) => x.id === esc.ticket_id);
    if (t) {
      t.normalized_status = 'escalated';
      t.raw_status = 'ESCALATED';
      t.updated_at = nowIso();
    }
    store.outbound.unshift({
      id: uid('log'),
      case_id: caseId,
      ticket_id: esc.ticket_id,
      org_slug: esc.org_slug,
      channel_type: 'escalation_notice',
      recipient: String(esc.draft_payload.escalation_authority || esc.escalate_to),
      subject: `[ESCALATION] SLA Breach Notice for ${esc.draft_payload.original_ticket_ref}`,
      body_html: `<p>${esc.reason}</p>`,
      body_json: JSON.stringify(esc.draft_payload, null, 2),
      pdf_path: null,
      receiver_token: null,
      token_expires_at: null,
      created_at: nowIso(),
    });
    await appendLedger(store, c, 'ESCALATION_APPROVED', 'citizen', { escalation_id: escId, ticket_id: esc.ticket_id });
    saveStore(store);
    return structuredClone(c);
  },

  async verifyCaseLedger(caseId: string): Promise<LedgerVerification> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    c.ledger_verification = await verifyLedger(c);
    saveStore(store);
    return c.ledger_verification;
  },

  async tamperLedger(caseId: string, action: 'tamper' | 'restore'): Promise<{ verification: LedgerVerification; entries: LedgerEntry[] }> {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    if (action === 'tamper') {
      if (c.ledger.length === 0) throw new Error('No ledger entries available to tamper.');
      const target = c.ledger[Math.min(1, c.ledger.length - 1)];
      if (!store.tamperBackup[caseId]) {
        store.tamperBackup[caseId] = { seq: target.seq, originalPayload: structuredClone(target.payload) };
      }
      target.payload = { ...target.payload, _tamper_test_mutation: 'amount_or_consent_altered_post_hoc' };
      target.tampered_overlay = true;
    } else {
      const b = store.tamperBackup[caseId];
      if (b) {
        const target = c.ledger.find((e) => e.seq === b.seq);
        if (target) {
          target.payload = b.originalPayload;
          target.tampered_overlay = false;
        }
        delete store.tamperBackup[caseId];
      }
    }
    c.ledger_verification = await verifyLedger(c);
    saveStore(store);
    return { verification: c.ledger_verification, entries: c.ledger };
  },

  downloadPdfClientSide(caseId: string): void {
    const store = loadStore();
    const c = store.cases[caseId];
    if (!c) throw new Error('Case not found.');
    const doc = new jsPDF();
    let y = 16;
    doc.setFontSize(14);
    doc.text(`ResolveRail Forensic Pack: ${c.id}`, 14, y);
    y += 8;
    doc.setFontSize(10);
    doc.text(`Authorizing User: ${c.authorizing_user} | Status: ${c.status}`, 14, y);
    y += 8;
    const summaryLines = doc.splitTextToSize(`Summary: ${c.canonical.problem_summary}`, 180);
    doc.text(summaryLines, 14, y);
    y += summaryLines.length * 5 + 6;
    for (const t of c.tickets) {
      if (y > 265) {
        doc.addPage();
        y = 16;
      }
      doc.setFontSize(10);
      doc.text(`${t.org_name} | Ref: ${t.external_ref || 'PENDING'} | Status: ${t.normalized_status}`, 14, y);
      y += 6;
      const evNames = t.attached_evidence.map((e) => e.filename).join(', ') || 'None';
      const wNames = (t.withheld_evidence || []).map((e) => e.filename).join(', ') || 'None';
      doc.setFontSize(8);
      doc.text(`Attached: ${evNames}`, 16, y);
      y += 5;
      doc.text(`Withheld: ${wNames}`, 16, y);
      y += 7;
    }
    doc.setFontSize(9);
    doc.text(`SHA-256 Tail: ${c.ledger_verification.tail_hash}`, 14, y);
    doc.save(`ResolveRail_Forensic_Pack_${c.id}.pdf`);
  },

  listOrgs() {
    const store = loadStore();
    return {
      orgs: store.orgs,
      external_packs: EXTERNAL_PACKS.map((p) => ({
        pack_id: p.pack_id,
        pack_name: p.pack_name,
        description: p.description,
        org_slugs: p.orgs.map((o) => o.slug),
      })),
    };
  },

  hotswapOrgs(opts: { pack_name?: string; raw_profile?: any }) {
    const store = loadStore();
    const validateMeta = ajv.compile(metaSchema);
    const installOne = (prof: any) => {
      if (!validateMeta(prof)) {
        throw new Error((validateMeta.errors || []).map((e) => `${e.instancePath} ${e.message}`).join('; '));
      }
      if (BUILTIN_ORGS.some((b) => b.slug === prof.slug)) {
        throw new Error(`Built-in org slug '${prof.slug}' cannot be overwritten.`);
      }
      if (!prof.schema_definition) throw new Error('External Org Profile requires schema_definition.');
      assertSafeSchema(prof.schema_definition);
      const entry: OrgProfileItem = {
        slug: String(prof.slug),
        pack_id: String(prof.pack_id),
        name: String(prof.name),
        domain: String(prof.domain),
        is_builtin: false,
        active: true,
        profile: prof,
        schema: prof.schema_definition,
      };
      const idx = store.orgs.findIndex((o) => o.slug === prof.slug);
      if (idx >= 0) store.orgs[idx] = entry;
      else store.orgs.push(entry);
    };

    if (opts.pack_name) {
      const pack = EXTERNAL_PACKS.find((p) => opts.pack_name!.includes(p.pack_id) || p.pack_id === opts.pack_name);
      if (!pack) throw new Error('External pack not found.');
      pack.orgs.forEach(installOne);
      saveStore(store);
      return { status: 'loaded', pack_id: pack.pack_id, loaded_orgs: pack.orgs.map((o) => o.slug) };
    }
    if (opts.raw_profile) {
      installOne(opts.raw_profile);
      saveStore(store);
      return { status: 'loaded', pack_id: opts.raw_profile.pack_id, loaded_orgs: [opts.raw_profile.slug] };
    }
    throw new Error('Provide pack_name or raw_profile.');
  },

  getSandboxConsole(orgSlug: string) {
    const store = loadStore();
    const org = store.orgs.find((o) => o.slug === orgSlug);
    if (!org) throw new Error('Organization not found.');
    const tickets: any[] = [];
    const questions: any[] = [];
    for (const c of Object.values(store.cases)) {
      for (const t of c.tickets) {
        if (t.org_slug === orgSlug) {
          const { withheld_evidence: _ignored, ...projected } = t;
          tickets.push(projected);
        }
      }
      for (const q of c.questions) {
        if (q.org_slug === orgSlug) questions.push(q);
      }
    }
    return {
      org: {
        slug: org.slug,
        name: org.name,
        domain: org.domain,
        sandbox_label: org.profile.sandbox_label || 'Simulated Sandbox Portal (Non-Production)',
        ticket_type: org.profile.ticket_type,
        evidence_policy: org.profile.evidence_policy,
        status_map: org.profile.status_map,
      },
      tickets,
      questions,
    };
  },

  listOutbound(): { logs: OutboundLogItem[] } {
    const store = loadStore();
    return { logs: store.outbound };
  },

  getReceiver(token: string) {
    const store = loadStore();
    const log = store.outbound.find((l) => l.receiver_token === token);
    if (!log) throw new Error('Secure receiver link not found.');
    if (log.token_expires_at && nowIso() > log.token_expires_at) {
      throw new Error('Secure receiver link has expired.');
    }
    const c = store.cases[log.case_id];
    const t = c?.tickets.find((x) => x.id === log.ticket_id);
    if (!t) throw new Error('Ticket not found.');
    const { withheld_evidence: _ignored, ...projected } = t;
    return { token, expires_at: log.token_expires_at, ticket: projected };
  },

  async respondReceiver(token: string, action: string, note: string, questionPrompt: string) {
    const store = loadStore();
    const log = store.outbound.find((l) => l.receiver_token === token);
    if (!log) throw new Error('Secure receiver link not found.');
    if (log.token_expires_at && nowIso() > log.token_expires_at) {
      throw new Error('Secure receiver link has expired.');
    }
    return staticEngine.sandboxAction(log.org_slug, log.case_id, action, note, questionPrompt);
  },

  getTelemetry(): TelemetryResponse {
    const k = telemetrySeed.k_threshold;
    const buckets = telemetrySeed.seeded_buckets.map((b) => {
      const suppressed = b.case_count < k;
      return {
        ...b,
        suppressed,
        suppression_note: suppressed ? `Insufficient volume (k < ${k}); granular metrics withheld under DPDP k-anonymity.` : null,
        avg_first_response_hours: suppressed ? null : b.avg_first_response_hours,
        avg_resolution_hours: suppressed ? null : b.avg_resolution_hours,
        sla_breach_rate_pct: suppressed ? null : b.sla_breach_rate_pct,
        top_friction_driver: suppressed ? 'Suppressed' : b.top_friction_driver,
      };
    });
    return {
      privacy_guarantee: telemetrySeed.privacy_guarantee,
      k_threshold: k,
      pii_exposed: false,
      buckets,
    };
  },
};
