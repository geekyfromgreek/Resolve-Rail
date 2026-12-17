from .base import OrgAdapter
from .email_smtp import EmailSmtpAdapter
from .sandbox import SandboxAdapter
from .secure_link import SecureLinkAdapter

ADAPTERS: dict[str, OrgAdapter] = {
    "sandbox_api": SandboxAdapter(),
    "email": EmailSmtpAdapter(),
    "secure_link": SecureLinkAdapter(),
}


def get_adapter(channel_type: str) -> OrgAdapter:
    return ADAPTERS.get(channel_type, ADAPTERS["sandbox_api"])
