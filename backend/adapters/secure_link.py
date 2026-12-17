import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from ..config import PUBLIC_BASE_URL
from ..db import utc_now_iso
from .base import OrgAdapter


class SecureLinkAdapter(OrgAdapter):
    channel_type = "secure_link"

    def create_ticket(self, draft: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        profile = context["profile"]
        case = context["case"]
        conn = context["conn"]
        ticket_id = context["ticket_id"]

        prefix = profile.get("id_prefix", "SLK")
        external_ref = f"{prefix}-LNK-{1000 + secrets.randbelow(9000)}"
        token = secrets.token_urlsafe(24)
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=72)).replace(microsecond=0).isoformat()
        link_url = f"{PUBLIC_BASE_URL}/#/receiver/{token}"

        conn.execute(
            """
            INSERT INTO outbound_logs (
                id, case_id, ticket_id, org_slug, channel_type, recipient,
                subject, body_html, body_json, pdf_path, receiver_token, token_expires_at, created_at
            ) VALUES (?, ?, ?, ?, 'secure_link', ?, ?, ?, ?, NULL, ?, ?, ?)
            """,
            (
                f"log_{uuid.uuid4().hex[:10]}",
                case["id"],
                ticket_id,
                profile["slug"],
                profile["name"],
                f"Secure Receiver Portal Link ({external_ref})",
                f"<p>Open zero-install portal: <a href='{link_url}'>{link_url}</a></p>",
                json.dumps(
                    {
                        "external_ref": external_ref,
                        "receiver_token": token,
                        "url": link_url,
                        "expires_at": expires_at,
                    },
                    indent=2,
                ),
                token,
                expires_at,
                utc_now_iso(),
            ),
        )

        return {
            "external_ref": external_ref,
            "raw_status": "LINK_ISSUED",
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
        return {"delivered": True, "external_ref": ref, "channel_type": self.channel_type}

    def handle_webhook(self, event: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        return {
            "raw_status": event.get("raw_status", "RECEIVER_UPDATED"),
            "normalized_status": event.get("normalized_status", "in_progress"),
            "note": event.get("note", ""),
            "question": event.get("question"),
        }
