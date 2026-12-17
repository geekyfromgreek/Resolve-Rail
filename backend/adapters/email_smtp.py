import html
import json
import secrets
import smtplib
import uuid
from email.message import EmailMessage
from typing import Any

from ..config import SMTP_FROM, SMTP_HOST, SMTP_PORT
from ..db import utc_now_iso
from ..pdf_pack import build_org_dispatch_pack
from .base import OrgAdapter


class EmailSmtpAdapter(OrgAdapter):
    channel_type = "email"

    def create_ticket(self, draft: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        profile = context["profile"]
        case = context["case"]
        conn = context["conn"]
        ticket_id = context["ticket_id"]

        prefix = profile.get("id_prefix", "EML")
        external_ref = f"{prefix}-EML-{1000 + secrets.randbelow(9000)}"
        recipient = next(
            (c.get("address") for c in profile.get("channels", []) if c.get("type") == "email" and c.get("address")),
            f"support@{profile['slug']}.example",
        )

        # Build strictly org-scoped PDF (no cross-org data leakage)
        ticket_stub = {
            "id": ticket_id,
            "org_slug": profile["slug"],
            "org_name": profile["name"],
            "external_ref": external_ref,
            "payload": draft["payload"],
            "attached_evidence": draft["allowed_evidence"],
        }
        pdf_path = build_org_dispatch_pack(case, ticket_stub, draft["delegation_statement"])

        subject = f"[ResolveRail {external_ref}] {profile['ticket_type']} for Case {case['id']}"
        body_html = (
            f"<h2>ResolveRail Schema-Validated Ticket: {html.escape(external_ref)}</h2>"
            f"<p><strong>Organization:</strong> {html.escape(profile['name'])}</p>"
            f"<p><strong>Delegation:</strong> {html.escape(draft['delegation_statement'])}</p>"
            f"<pre>{html.escape(json.dumps(draft['payload'], indent=2))}</pre>"
        )
        body_json = json.dumps(
            {
                "external_ref": external_ref,
                "case_id": case["id"],
                "ticket_type": profile["ticket_type"],
                "payload": draft["payload"],
                "allowed_evidence": [e["filename"] for e in draft["allowed_evidence"]],
            },
            indent=2,
        )

        if SMTP_HOST:
            try:
                msg = EmailMessage()
                msg["Subject"] = subject
                msg["From"] = SMTP_FROM
                msg["To"] = recipient
                msg.set_content(body_json)
                msg.add_alternative(body_html, subtype="html")
                msg.add_attachment(
                    pdf_path.read_bytes(),
                    maintype="application",
                    subtype="pdf",
                    filename=pdf_path.name,
                )
                with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=3) as server:
                    server.send_message(msg)
            except Exception:
                pass

        conn.execute(
            """
            INSERT INTO outbound_logs (
                id, case_id, ticket_id, org_slug, channel_type, recipient,
                subject, body_html, body_json, pdf_path, receiver_token, token_expires_at, created_at
            ) VALUES (?, ?, ?, ?, 'email', ?, ?, ?, ?, ?, NULL, NULL, ?)
            """,
            (
                f"log_{uuid.uuid4().hex[:10]}",
                case["id"],
                ticket_id,
                profile["slug"],
                recipient,
                subject,
                body_html,
                body_json,
                str(pdf_path),
                utc_now_iso(),
            ),
        )

        return {
            "external_ref": external_ref,
            "raw_status": "EMAIL_DISPATCHED",
            "normalized_status": "submitted",
            "channel_type": self.channel_type,
        }

    def fetch_status(self, ref: str, context: dict[str, Any]) -> dict[str, Any]:
        ticket = context["ticket"]
        return {
            "external_ref": ref,
            "raw_status": ticket["raw_status"],
            "normalized_status": ticket["normalized_status"],
        }

    def send_message(self, ref: str, payload: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        conn = context["conn"]
        case = context["case"]
        ticket = context["ticket"]
        profile = context["profile"]
        recipient = f"support@{profile['slug']}.example"
        conn.execute(
            """
            INSERT INTO outbound_logs (
                id, case_id, ticket_id, org_slug, channel_type, recipient,
                subject, body_html, body_json, pdf_path, receiver_token, token_expires_at, created_at
            ) VALUES (?, ?, ?, ?, 'email_reply', ?, ?, ?, ?, NULL, NULL, NULL, ?)
            """,
            (
                f"log_{uuid.uuid4().hex[:10]}",
                case["id"],
                ticket["id"],
                profile["slug"],
                recipient,
                f"Re: [{ref}] Citizen Clarification",
                f"<p>{html.escape(str(payload.get('answer_text', '')))}</p>",
                json.dumps(payload, indent=2),
                utc_now_iso(),
            ),
        )
        return {"delivered": True, "external_ref": ref, "channel_type": self.channel_type}

    def handle_webhook(self, event: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        return {
            "raw_status": event.get("raw_status", "REPLIED"),
            "normalized_status": event.get("normalized_status", "in_progress"),
            "note": event.get("note", ""),
            "question": event.get("question"),
        }
