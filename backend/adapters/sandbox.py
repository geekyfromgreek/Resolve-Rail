import secrets
from typing import Any

from .base import OrgAdapter


class SandboxAdapter(OrgAdapter):
    channel_type = "sandbox_api"

    def create_ticket(self, draft: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        profile = context["profile"]
        prefix = profile.get("id_prefix", profile["slug"][:4].upper())
        rand_num = 1000 + (secrets.randbelow(9000))
        external_ref = f"{prefix}-{rand_num}"
        status_map = profile.get("status_map", {})
        initial_raw = next(iter(status_map.keys()), "SUBMITTED")
        return {
            "external_ref": external_ref,
            "raw_status": initial_raw,
            "normalized_status": status_map.get(initial_raw, "submitted"),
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
        return {
            "delivered": True,
            "external_ref": ref,
            "channel_type": self.channel_type,
            "relayed_payload": payload,
        }

    def handle_webhook(self, event: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        profile = context["profile"]
        raw_status = event.get("raw_status", "IN_PROGRESS")
        status_map = profile.get("status_map", {})
        normalized = event.get("normalized_status") or status_map.get(raw_status, "in_progress")
        return {
            "raw_status": raw_status,
            "normalized_status": normalized,
            "note": event.get("note", ""),
            "question": event.get("question"),
        }
