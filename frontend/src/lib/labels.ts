export const FIELD_LABELS: Record<string, string> = {
  upi_txn_id: 'UPI Transaction ID',
  payer_vpa: 'Your UPI ID (Payer VPA)',
  payee_vpa: 'Recipient UPI ID (Payee VPA)',
  vpa: 'Suspect UPI ID (VPA)',
  suspect_vpa: 'Suspect UPI ID (VPA)',
  amount_inr: 'Disputed Amount (INR)',
  amount: 'Disputed Amount (INR)',
  amount_lost_inr: 'Amount Lost (INR)',
  billed_amount_inr: 'Billed Amount (INR)',
  requested_amount_inr: 'Requested Amount (INR)',
  settlement_amount_inr: 'Settlement Amount (INR)',
  order_amount_inr: 'Order Amount (INR)',
  disputed_amount_inr: 'Disputed Amount (INR)',
  txn_timestamp: 'Transaction Timestamp',
  debit_date: 'Debit Date & Time',
  incident_timestamp: 'Incident Timestamp',
  delivery_date: 'Delivery Date',
  admission_date: 'Hospital Admission Date',
  account_last4: 'Bank Account (Last 4 Digits)',
  rrn: 'Bank Reference Number (RRN)',
  dispute_reason: 'Dispute Category',
  dispute_type: 'Dispute Category',
  incident_category: 'Incident Category',
  summary: 'Case Summary',
  timeline_summary: 'Incident Timeline Summary',
  freeze_requested: 'Beneficiary Account Freeze Requested',
  upi_app_ticket_ref: 'UPI App Ticket Reference',
  bank_ticket_ref: 'Remitter Bank Ticket Reference',
  uhid: 'Patient Hospital ID (UHID)',
  claim_id: 'Insurance Claim ID',
  policy_number: 'Health Policy Number',
  discharge_summary_code: 'Diagnosis Code (ICD)',
  icd_code: 'Diagnosis Code (ICD)',
  hold_reason: 'Claim Hold Reason',
  hospital_ticket_ref: 'Hospital Desk Reference',
  query_response_summary: 'Clinical Query Summary',
  tpa_preauth_ref: 'TPA Pre-Auth Reference',
  escalation_note: 'Requested Resolution',
  order_id: 'Marketplace Order ID',
  item_sku: 'Product SKU',
  damage_description: 'Damage Description',
  awb_tracking_id: 'Courier Tracking ID (AWB)',
  tracking_id: 'Courier Tracking ID (AWB)',
  inspection_notes: 'Inspection Notes',
  marketplace_ticket_ref: 'Marketplace Ticket Reference',
  subscriber_id: 'Subscriber ID',
  invoice_number: 'Invoice Number',
  billing_issue: 'Billing Issue Summary',
  operator_ticket_ref: 'Operator Ticket Reference',
  issue_note: 'Issue Description',
};

export const ISSUE_LABELS: Record<string, string> = {
  scam_transfer: 'UPI Scam / Unauthorized Fraud Transfer',
  upi_debited_not_credited: 'UPI Debited, Not Credited',
  cashless_claim_hold: 'Cashless Hospital Claim Hold-Up',
  damaged_parcel: 'Damaged Parcel in Transit',
  billing_dispute: 'Telecom / Utility Billing Dispute',
};

export const EVIDENCE_CATEGORY_LABELS: Record<string, string> = {
  payment_screenshot: 'Payment Receipt Screenshot',
  merchant_chat: 'Caller / Scammer Chat Export',
  statement_extract: 'Bank Mini-Statement Extract',
  forensic_timeline: 'Structured Incident Timeline',
  sha256_evidence_pack: 'SHA-256 Proof Pack',
  full_aadhaar: 'Full Aadhaar KYC Document',
  pan_card: 'PAN Card Document',
  full_account_number: 'Full Bank Account Number',
  phone_number: 'Personal Mobile Number',
  sms_alert: 'Bank SMS Alert',
  freeze_request: 'Account Freeze Request',
  discharge_summary: 'Signed Clinical Discharge Summary',
  hospital_bill: 'Itemized Hospital Bill',
  preauth_form: 'Cashless Pre-Authorization Form',
  policy_schedule: 'Insurance Policy Schedule',
  unboxing_photo: 'Unboxing Damage Photo',
  packaging_label_photo: 'Courier Shipping Label Photo',
  tax_invoice: 'Marketplace Tax Invoice',
  bill_pdf: 'Monthly Billing PDF',
};

export function humanFieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return key
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function humanCategoryLabel(cat: string): string {
  return EVIDENCE_CATEGORY_LABELS[cat] || humanFieldLabel(cat);
}

export function humanIssueLabel(issue: string): string {
  return ISSUE_LABELS[issue] || humanFieldLabel(issue);
}
