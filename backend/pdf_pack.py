import json
from pathlib import Path
from typing import Any

from fpdf import FPDF, XPos, YPos

from .config import PDF_DIR


def _safe_ascii(text: Any) -> str:
    s = str(text if text is not None else "")
    s = s.replace("\u2014", "-").replace("\u2013", "-")
    return s.encode("latin-1", "replace").decode("latin-1")


class ForensicPDF(FPDF):
    def header(self) -> None:
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(20, 20, 19)
        self.cell(
            0,
            8,
            "RESOLVERAIL FORENSIC RECORD (NON-PRODUCTION SANDBOX)",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.set_draw_color(229, 226, 220)
        self.line(10, 18, 200, 18)
        self.ln(4)

    def footer(self) -> None:
        self.set_y(-15)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(87, 83, 78)
        self.cell(
            0,
            10,
            _safe_ascii(
                f"Page {self.page_no()} | Hash chain proves non-alteration after logging; it does not verify factual truth."
            ),
            align="C",
        )

    def write_line(self, text: str, h: float = 6) -> None:
        self.set_x(self.l_margin)
        self.cell(0, h, _safe_ascii(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def write_block(self, text: str, h: float = 4.8) -> None:
        self.set_x(self.l_margin)
        self.multi_cell(self.epw, h, _safe_ascii(text), wrapmode="CHAR")


def build_user_forensic_pack(
    case: dict[str, Any],
    tickets: list[dict[str, Any]],
    ledger_entries: list[dict[str, Any]],
    verification: dict[str, Any],
) -> Path:
    """Full case forensic PDF strictly for the authorizing user."""
    out_path = PDF_DIR / f"user_forensic_{case['id']}.pdf"
    pdf = ForensicPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 15)
    pdf.set_text_color(20, 20, 19)
    pdf.write_line(f"Case Forensic Pack: {case['id']}", h=9)

    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(87, 83, 78)
    pdf.write_line(
        f"Authorizing User: {case.get('authorizing_user', 'Demo Citizen')} | Status: {case.get('status')}"
    )
    pdf.write_line(
        f"Created UTC: {case.get('created_at')} | Integrity Valid: {verification.get('valid')}"
    )
    pdf.ln(4)

    canonical = case.get("canonical", {})
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(20, 20, 19)
    pdf.write_line("1. Confirmed Case Summary (PII Masked)", h=7)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.write_block(canonical.get("problem_summary", ""), h=5.5)
    pdf.ln(2)
    pdf.set_font("Courier", "", 8.5)
    pdf.write_block(f"Identifiers: {json.dumps(canonical.get('identifiers', {}), ensure_ascii=True)}")
    pdf.ln(4)

    pdf.set_font("Helvetica", "B", 11)
    pdf.write_line("2. Dispatched Organization Tickets & Selective Disclosure", h=7)
    for t in tickets:
        pdf.set_font("Helvetica", "B", 9.5)
        pdf.write_line(
            f"{t['org_name']} | Ref: {t.get('external_ref') or 'PENDING'} | Status: {t['normalized_status']}"
        )
        pdf.set_font("Courier", "", 8)
        allowed_names = [e.get("filename") for e in t.get("attached_evidence", [])]
        withheld_names = [e.get("filename") for e in t.get("withheld_evidence", [])]
        pdf.write_block(f"Payload: {json.dumps(t.get('payload', {}), ensure_ascii=True)}", h=4.5)
        pdf.write_block(f"Attached Evidence: {allowed_names or ['None']}", h=4.5)
        pdf.write_block(f"Withheld by Policy: {withheld_names or ['None']}", h=4.5)
        pdf.ln(2)

    pdf.set_font("Helvetica", "B", 11)
    pdf.write_line("3. Tamper-Evident SHA-256 Audit Chain", h=7)
    pdf.set_font("Courier", "", 7.5)
    pdf.write_block(f"Tail Hash: {verification.get('tail_hash', '')}", h=4.5)
    for entry in ledger_entries:
        pdf.write_block(
            f"#{entry['seq']} [{entry['timestamp']}] {entry['event_type']} by {entry['actor']} | hash={entry['event_hash'][:16]}...",
            h=4.2,
        )

    pdf.output(str(out_path))
    return out_path


def build_org_dispatch_pack(
    case: dict[str, Any],
    ticket: dict[str, Any],
    delegation_statement: str,
) -> Path:
    """Strictly org-scoped dispatch PDF containing ONLY allowed payload & evidence for this org."""
    out_path = PDF_DIR / f"org_dispatch_{case['id']}_{ticket['org_slug']}.pdf"
    pdf = ForensicPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 14)
    pdf.write_line(f"Organization Dispatch Packet: {ticket['org_name']}", h=8)
    pdf.set_font("Helvetica", "", 9.5)
    pdf.set_text_color(87, 83, 78)
    pdf.write_line(f"Case ID: {case['id']} | Ticket Ref: {ticket.get('external_ref') or ticket['id']}")
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.set_text_color(20, 20, 19)
    pdf.write_line("Delegation & Authorization Statement")
    pdf.set_font("Helvetica", "", 9)
    pdf.write_block(delegation_statement, h=5)
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.write_line("Schema-Validated Ticket Payload")
    pdf.set_font("Courier", "", 8.5)
    pdf.write_block(json.dumps(ticket.get("payload", {}), indent=2, ensure_ascii=True))
    pdf.ln(3)

    pdf.set_font("Helvetica", "B", 10.5)
    pdf.write_line("Permitted Evidence Manifest")
    pdf.set_font("Courier", "", 8.5)
    for ev in ticket.get("attached_evidence", []):
        pdf.write_block(
            f"- {ev.get('filename')} [{ev.get('category')}] sha256={ev.get('sha256', '')[:16]}...",
            h=4.5,
        )
    if not ticket.get("attached_evidence"):
        pdf.write_line("No attachments included for this organization.", h=5)

    pdf.output(str(out_path))
    return out_path
