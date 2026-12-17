import hashlib
import json
import sqlite3
from typing import Any

from .config import ENABLE_TAMPER_DEMO
from .db import utc_now_iso

GENESIS_HASH = "0" * 64


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def compute_event_hash(
    prev_hash: str,
    case_id: str,
    seq: int,
    timestamp: str,
    event_type: str,
    actor: str,
    payload_hash: str,
) -> str:
    preimage = f"{prev_hash}|{case_id}|{seq}|{timestamp}|{event_type}|{actor}|{payload_hash}"
    return sha256_text(preimage)


def append_event(
    conn: sqlite3.Connection,
    case_id: str,
    event_type: str,
    actor: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    row = conn.execute(
        "SELECT seq, event_hash FROM audit_ledger WHERE case_id = ? ORDER BY seq DESC LIMIT 1",
        (case_id,),
    ).fetchone()
    prev_hash = row["event_hash"] if row else GENESIS_HASH

    next_seq_row = conn.execute(
        "SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM audit_ledger"
    ).fetchone()
    seq = int(next_seq_row["next_seq"])
    timestamp = utc_now_iso()
    payload_str = canonical_json(payload)
    payload_hash = sha256_text(payload_str)
    event_hash = compute_event_hash(
        prev_hash=prev_hash,
        case_id=case_id,
        seq=seq,
        timestamp=timestamp,
        event_type=event_type,
        actor=actor,
        payload_hash=payload_hash,
    )
    conn.execute(
        """
        INSERT INTO audit_ledger (seq, case_id, timestamp, event_type, actor, payload_json, payload_hash, prev_hash, event_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (seq, case_id, timestamp, event_type, actor, payload_str, payload_hash, prev_hash, event_hash),
    )
    return {
        "seq": seq,
        "case_id": case_id,
        "timestamp": timestamp,
        "event_type": event_type,
        "actor": actor,
        "payload": payload,
        "payload_hash": payload_hash,
        "prev_hash": prev_hash,
        "event_hash": event_hash,
    }


def get_ledger_entries(conn: sqlite3.Connection, case_id: str) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM audit_ledger WHERE case_id = ? ORDER BY seq ASC",
        (case_id,),
    ).fetchall()
    tamper = conn.execute(
        "SELECT tampered_seq, tampered_payload_json FROM demo_tamper_state WHERE case_id = ?",
        (case_id,),
    ).fetchone()

    result: list[dict[str, Any]] = []
    for r in rows:
        payload_raw = r["payload_json"]
        is_tampered_overlay = False
        if tamper and int(tamper["tampered_seq"]) == int(r["seq"]):
            payload_raw = tamper["tampered_payload_json"]
            is_tampered_overlay = True
        try:
            payload_obj = json.loads(payload_raw)
        except Exception:
            payload_obj = {"raw": payload_raw}
        result.append(
            {
                "seq": int(r["seq"]),
                "case_id": r["case_id"],
                "timestamp": r["timestamp"],
                "event_type": r["event_type"],
                "actor": r["actor"],
                "payload": payload_obj,
                "payload_raw": payload_raw,
                "payload_hash": r["payload_hash"],
                "prev_hash": r["prev_hash"],
                "event_hash": r["event_hash"],
                "tampered_overlay": is_tampered_overlay,
            }
        )
    return result


def verify_chain(conn: sqlite3.Connection, case_id: str) -> dict[str, Any]:
    entries = get_ledger_entries(conn, case_id)
    if not entries:
        return {
            "valid": True,
            "checked_count": 0,
            "broken_at_seq": None,
            "failure_reason": None,
            "tail_hash": GENESIS_HASH,
            "tamper_active": False,
        }

    expected_prev = GENESIS_HASH
    prev_seq = -1
    for entry in entries:
        seq = entry["seq"]
        if seq <= prev_seq:
            return {
                "valid": False,
                "checked_count": len(entries),
                "broken_at_seq": seq,
                "failure_reason": "Non-monotonic sequence index detected.",
                "tail_hash": entries[-1]["event_hash"],
                "tamper_active": any(e["tampered_overlay"] for e in entries),
            }
        prev_seq = seq

        if entry["prev_hash"] != expected_prev:
            return {
                "valid": False,
                "checked_count": len(entries),
                "broken_at_seq": seq,
                "failure_reason": "prev_hash mismatch against preceding event_hash.",
                "tail_hash": entries[-1]["event_hash"],
                "tamper_active": any(e["tampered_overlay"] for e in entries),
            }

        recomputed_payload_hash = sha256_text(canonical_json(entry["payload"]))
        if recomputed_payload_hash != entry["payload_hash"]:
            return {
                "valid": False,
                "checked_count": len(entries),
                "broken_at_seq": seq,
                "failure_reason": f"Payload SHA-256 mismatch at seq #{seq}: stored record was altered after logging.",
                "tail_hash": entries[-1]["event_hash"],
                "tamper_active": any(e["tampered_overlay"] for e in entries),
            }

        recomputed_event_hash = compute_event_hash(
            prev_hash=entry["prev_hash"],
            case_id=entry["case_id"],
            seq=seq,
            timestamp=entry["timestamp"],
            event_type=entry["event_type"],
            actor=entry["actor"],
            payload_hash=recomputed_payload_hash,
        )
        if recomputed_event_hash != entry["event_hash"]:
            return {
                "valid": False,
                "checked_count": len(entries),
                "broken_at_seq": seq,
                "failure_reason": f"event_hash verification failed at seq #{seq}.",
                "tail_hash": entries[-1]["event_hash"],
                "tamper_active": any(e["tampered_overlay"] for e in entries),
            }

        expected_prev = entry["event_hash"]

    return {
        "valid": True,
        "checked_count": len(entries),
        "broken_at_seq": None,
        "failure_reason": None,
        "tail_hash": expected_prev,
        "tamper_active": False,
    }


def simulate_tamper(conn: sqlite3.Connection, case_id: str) -> dict[str, Any]:
    if not ENABLE_TAMPER_DEMO:
        raise PermissionError("Tamper simulation is disabled in this environment.")
    rows = conn.execute(
        "SELECT seq, payload_json FROM audit_ledger WHERE case_id = ? ORDER BY seq ASC",
        (case_id,),
    ).fetchall()
    if not rows:
        raise ValueError("No ledger entries available to tamper.")
    target = rows[min(1, len(rows) - 1)]
    payload = json.loads(target["payload_json"])
    payload["_tamper_test_mutation"] = "amount_or_consent_altered_post_hoc"
    mutated_json = canonical_json(payload)
    conn.execute(
        """
        INSERT INTO demo_tamper_state (case_id, tampered_seq, tampered_payload_json, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(case_id) DO UPDATE SET
            tampered_seq = excluded.tampered_seq,
            tampered_payload_json = excluded.tampered_payload_json,
            created_at = excluded.created_at
        """,
        (case_id, int(target["seq"]), mutated_json, utc_now_iso()),
    )
    return verify_chain(conn, case_id)


def restore_demo_tamper(conn: sqlite3.Connection, case_id: str) -> dict[str, Any]:
    conn.execute("DELETE FROM demo_tamper_state WHERE case_id = ?", (case_id,))
    return verify_chain(conn, case_id)
