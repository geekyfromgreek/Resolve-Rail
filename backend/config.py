import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
PROTOCOL_DIR = ROOT_DIR / "protocol"
ORGS_DIR = PROTOCOL_DIR / "orgs"
SCHEMAS_DIR = PROTOCOL_DIR / "schemas"
EXTERNAL_PACKS_DIR = PROTOCOL_DIR / "external_packs"
FIXTURES_DIR = PROTOCOL_DIR / "fixtures"
META_SCHEMA_PATH = PROTOCOL_DIR / "profile_metaschema.json"

DATA_DIR = ROOT_DIR / "backend" / "data"
DB_PATH = Path(os.getenv("RESOLVERAIL_DB_PATH", str(DATA_DIR / "resolverail.db")))
EVIDENCE_DIR = DATA_DIR / "evidence"
PDF_DIR = DATA_DIR / "pdfs"

USE_CACHED_AI = os.getenv("USE_CACHED_AI", "true").lower() in ("1", "true", "yes")
ENABLE_TAMPER_DEMO = os.getenv("ENABLE_TAMPER_DEMO", "true").lower() in ("1", "true", "yes")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "gemini-2.5-flash")

SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "1025"))
SMTP_FROM = os.getenv("SMTP_FROM", "dispatch@resolverail.local")
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:5173")

for directory in (DATA_DIR, EVIDENCE_DIR, PDF_DIR):
    directory.mkdir(parents=True, exist_ok=True)
