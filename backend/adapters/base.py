from abc import ABC, abstractmethod
from typing import Any


class OrgAdapter(ABC):
    channel_type: str

    @abstractmethod
    def create_ticket(self, draft: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        """Dispatch a schema-validated ticket and return external_ref + initial raw_status."""

    @abstractmethod
    def fetch_status(self, ref: str, context: dict[str, Any]) -> dict[str, Any]:
        """Query current raw status for a dispatched ticket."""

    @abstractmethod
    def send_message(self, ref: str, payload: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        """Relay a user answer or follow-up message to the organization."""

    @abstractmethod
    def handle_webhook(self, event: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        """Normalize an inbound webhook/callback event from the organization."""
