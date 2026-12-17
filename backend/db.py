import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from .config import DB_PATH, ORGS_DIR, SCHEMAS_DIR


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


@contextmanager
def get_conn(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    path = db_path or DB_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    authorizing_user TEXT NOT NULL DEFAULT 'Demo Citizen',
    raw_text TEXT NOT NULL,
    masked_text TEXT NOT NULL,
    pii_report_json TEXT NOT NULL,
    canonical_json TEXT NOT NULL,
    field_provenance_json TEXT NOT NULL,
    user_confirmed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    org_plan_json TEXT NOT NULL DEFAULT '[]',
    profile_snapshot_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence_items (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    category TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    preview_note TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS org_profiles (
    slug TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    name TEXT NOT NULL,
    domain TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    profile_json TEXT NOT NULL,
    schema_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_drafts (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    org_slug TEXT NOT NULL,
    ticket_type TEXT NOT NULL,
    wave INTEGER NOT NULL,
    depends_on_json TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    allowed_evidence_json TEXT NOT NULL,
    withheld_evidence_json TEXT NOT NULL,
    selected_evidence_json TEXT NOT NULL,
    schema_valid INTEGER NOT NULL DEFAULT 0,
    validation_errors_json TEXT NOT NULL DEFAULT '[]',
    delegation_statement TEXT NOT NULL,
    included INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consent_records (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    authorizing_user TEXT NOT NULL,
    relay_permitted INTEGER NOT NULL DEFAULT 1,
    delegation_statement TEXT NOT NULL,
    draft_bundle_hash TEXT NOT NULL,
    approved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dispatched_tickets (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    draft_id TEXT NOT NULL REFERENCES ticket_drafts(id),
    org_slug TEXT NOT NULL,
    org_name TEXT NOT NULL,
    channel_type TEXT NOT NULL,
    external_ref TEXT,
    raw_status TEXT NOT NULL,
    normalized_status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    attached_evidence_json TEXT NOT NULL,
    withheld_evidence_json TEXT NOT NULL,
    first_response_due TEXT NOT NULL,
    resolution_due TEXT NOT NULL,
    sla_breached INTEGER NOT NULL DEFAULT 0,
    dispatched_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    ticket_id TEXT NOT NULL REFERENCES dispatched_tickets(id) ON DELETE CASCADE,
    org_slug TEXT NOT NULL,
    org_name TEXT NOT NULL,
    prompt_text TEXT NOT NULL,
    answer_text TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    answered_at TEXT
);

CREATE TABLE IF NOT EXISTS escalations (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    ticket_id TEXT NOT NULL REFERENCES dispatched_tickets(id) ON DELETE CASCADE,
    org_slug TEXT NOT NULL,
    escalate_to TEXT NOT NULL,
    reason TEXT NOT NULL,
    draft_payload_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL,
    approved_at TEXT
);

CREATE TABLE IF NOT EXISTS outbound_logs (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    ticket_id TEXT NOT NULL REFERENCES dispatched_tickets(id) ON DELETE CASCADE,
    org_slug TEXT NOT NULL,
    channel_type TEXT NOT NULL,
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    body_json TEXT NOT NULL,
    pdf_path TEXT,
    receiver_token TEXT,
    token_expires_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_ledger (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    timestamp TEXT NOT NULL,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    event_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS demo_tamper_state (
    case_id TEXT PRIMARY KEY REFERENCES cases(id) ON DELETE CASCADE,
    tampered_seq INTEGER NOT NULL,
    tampered_payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS prevent_ledger_delete
BEFORE DELETE ON audit_ledger
BEGIN
    SELECT RAISE(ABORT, 'audit_ledger is append-only');
END;

CREATE TRIGGER IF NOT EXISTS prevent_ledger_update
BEFORE UPDATE ON audit_ledger
BEGIN
    SELECT RAISE(ABORT, 'audit_ledger is append-only');
END;
"""


def sync_builtin_profiles(conn: sqlite3.Connection) -> None:
    if not ORGS_DIR.exists():
        return
    now = utc_now_iso()
    for org_file in sorted(ORGS_DIR.glob("*.json")):
        profile = json.loads(org_file.read_text(encoding="utf-8"))
        schema_obj = profile.get("schema_definition")
        if schema_obj is None and profile.get("schema"):
            rel = profile["schema"]
            schema_path = SCHEMAS_DIR / Path(rel).name
            if schema_path.exists():
                schema_obj = json.loads(schema_path.read_text(encoding="utf-8"))
        if schema_obj is None:
            schema_obj = {"type": "object", "properties": {}}
        conn.execute(
            """
            INSERT INTO org_profiles (slug, pack_id, name, domain, is_builtin, active, profile_json, schema_json, updated_at)
            VALUES (?, ?, ?, ?, 1, 1, ?, ?, ?)
            ON CONFLICT(slug) DO UPDATE SET
                pack_id = excluded.pack_id,
                name = excluded.name,
                domain = excluded.domain,
                profile_json = excluded.profile_json,
                schema_json = excluded.schema_json,
                updated_at = excluded.updated_at
            """,
            (
                profile["slug"],
                profile["pack_id"],
                profile["name"],
                profile["domain"],
                json.dumps(profile),
                json.dumps(schema_obj),
                now,
            ),
        )


def init_db(db_path: Path | None = None) -> None:
    with get_conn(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        sync_builtin_profiles(conn)
