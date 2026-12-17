import html
import json
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from .adapters import get_adapter
from .composer import filter_evidence_by_policy, validate_against_schema
from .db import utc_now_iso
from .ledger import append_event, canonical_json, sha256_text


def compute_draft_bundle_hash(drafts: list[dict[str, Any]], relay_permitted: bool, authorizing_user: str) -> str:
    summary = [
        {
            "id": d["id"],
            "org_slug": d["org_slug"],
            "included": bool(d["included"]),
            "payload": d["payload"],
            "selected_evidence_ids": d["selected_evidence"],
            "delegation_statement": d["delegation_statement"],
        }
        for d in sorted(drafts, key=lambda x: x["org_slug"])
    ]
    return sha256_text(
        canonical_json(
            {
                "drafts": summary,
                "relay_permitted": bool(relay_permitted),
                "authorizing_user": authorizing_user,
            }
        )
    )


def _deserialize_draft(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "case_id": row["case_id"],
        "org_slug": row["org_slug"],
        "ticket_type": row["ticket_type"],
        "wave": int(row["wave"]),
        "depends_on": json.loads(row["depends_on_json"]),
        "payload": json.loads(row["payload_json"]),
        "allowed_evidence": json.loads(row["allowed_evidence_json"]),
        "withheld_evidence": json.loads(row["withheld_evidence_json"]),
        "selected_evidence": json.loads(row["selected_evidence_json"]),
        "schema_valid": bool(row["schema_valid"]),
        "validation_errors": json.loads(row["validation_errors_json"]),
        "delegation_statement": row["delegation_statement"],
        "included": bool(row["included"]),
        "updated_at": row["updated_at"],
    }


def dispatch_case(
    conn: sqlite3.Connection,
    case_id: str,
    authorizing_user: str,
    relay_permitted: bool,
    simulate_fail_org: str | None = None,
) -> list[dict[str, Any]]:
    case_row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if not case_row:
        raise ValueError("Case not found.")
    if case_row["status"] not in ("COMPOSED", "APPROVED", "DISPATCHING", "ACTIVE"):
        raise ValueError(f"Case cannot be dispatched from status '{case_row['status']}'.")

    draft_rows = conn.execute(
        "SELECT * FROM ticket_drafts WHERE case_id = ? ORDER BY wave ASC, org_slug ASC",
        (case_id,),
    ).fetchall()
    if not draft_rows:
        raise ValueError("No ticket drafts found for case.")

    drafts = [_deserialize_draft(r) for r in draft_rows]
    included_drafts = [d for d in drafts if d["included"]]
    if not included_drafts:
        raise ValueError("At least one organization draft must be included for dispatch.")

    included_slugs = {d["org_slug"] for d in included_drafts}
    for d in included_drafts:
        for dep in d["depends_on"]:
            parent_slug = dep.get("org")
            if parent_slug not in included_slugs:
                raise ValueError(
                    f"Dependency closure violation: '{d['org_slug']}' requires '{parent_slug}' to be included."
                )

    snapshot = json.loads(case_row["profile_snapshot_json"])
    evidence_rows = conn.execute("SELECT * FROM evidence_items WHERE case_id = ?", (case_id,)).fetchall()
    all_evidence = [dict(r) for r in evidence_rows]

    # Gate 1: Strict pre-dispatch schema check + re-verify default-deny evidence policy
    for d in included_drafts:
        snap = snapshot.get(d["org_slug"])
        if not snap:
            raise ValueError(f"Missing snapshotted Org Profile for '{d['org_slug']}'.")
        profile = snap["profile"]
        schema_obj = snap["schema"]
        deferred = profile.get("deferred_fields", [])
        ok, errs = validate_against_schema(d["payload"], schema_obj, deferred_fields=deferred, phase="pre_dispatch")
        if not ok:
            raise ValueError(f"Schema gate blocked '{d['org_slug']}': {'; '.join(errs)}")

        allowed, _ = filter_evidence_by_policy(all_evidence, profile["evidence_policy"])
        allowed_ids = {e["id"] for e in allowed}
        for sel_id in d["selected_evidence"]:
            if sel_id not in allowed_ids:
                raise PermissionError(
                    f"Evidence policy violation: item '{sel_id}' is denied for '{d['org_slug']}'."
                )

    bundle_hash = compute_draft_bundle_hash(drafts, relay_permitted, authorizing_user)

    # Atomic state guard
    if case_row["status"] == "COMPOSED":
        conn.execute(
            "UPDATE cases SET status = 'APPROVED', authorizing_user = ?, updated_at = ? WHERE id = ? AND status = 'COMPOSED'",
            (authorizing_user, utc_now_iso(), case_id),
        )
        delegation_summary = f"Approved {len(included_drafts)} organization tickets under Consent Gate."
        conn.execute(
            """
            INSERT INTO consent_records (id, case_id, authorizing_user, relay_permitted, delegation_statement, draft_bundle_hash, approved_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"cons_{uuid.uuid4().hex[:10]}",
                case_id,
                authorizing_user,
                1 if relay_permitted else 0,
                delegation_summary,
                bundle_hash,
                utc_now_iso(),
            ),
        )
        append_event(
            conn,
            case_id,
            "CONSENT_APPROVED",
            authorizing_user,
            {
                "included_orgs": [d["org_slug"] for d in included_drafts],
                "relay_permitted": relay_permitted,
                "draft_bundle_hash": bundle_hash,
            },
        )

    conn.execute("UPDATE cases SET status = 'DISPATCHING', updated_at = ? WHERE id = ?", (utc_now_iso(), case_id))

    # Load already-dispatched tickets for idempotent retry
    existing_rows = conn.execute("SELECT * FROM dispatched_tickets WHERE case_id = ?", (case_id,)).fetchall()
    existing_by_org = {r["org_slug"]: dict(r) for r in existing_rows}
    parent_refs: dict[str, str] = {
        slug: row["external_ref"]
        for slug, row in existing_by_org.items()
        if row.get("external_ref") and row.get("normalized_status") != "failed"
    }

    case_dict = dict(case_row)
    case_dict["canonical"] = json.loads(case_row["canonical_json"])

    waves = sorted({d["wave"] for d in included_drafts})
    for wave in waves:
        wave_drafts = [d for d in included_drafts if d["wave"] == wave]
        for d in wave_drafts:
            slug = d["org_slug"]
            existing = existing_by_org.get(slug)
            if existing and existing.get("external_ref") and existing.get("normalized_status") != "failed":
                continue

            snap = snapshot[slug]
            profile = snap["profile"]
            schema_obj = snap["schema"]
            payload = dict(d["payload"])

            # Check parent references and inject (requires relay_permitted)
            missing_parents = []
            for dep in d["depends_on"]:
                p_org = dep["org"]
                p_ref = parent_refs.get(p_org)
                if not relay_permitted:
                    missing_parents.append(f"{p_org} (cross-org relay disabled)")
                elif not p_ref:
                    missing_parents.append(p_org)
                else:
                    payload[dep["as"]] = p_ref

            now = utc_now_iso()
            sla = profile.get("sla", {"first_response_hours": 24, "resolution_hours": 72})
            first_due = (datetime.now(timezone.utc) + timedelta(hours=float(sla["first_response_hours"]))).replace(microsecond=0).isoformat()
            res_due = (datetime.now(timezone.utc) + timedelta(hours=float(sla["resolution_hours"]))).replace(microsecond=0).isoformat()

            selected_set = set(d["selected_evidence"])
            attached_evidence = [e for e in d["allowed_evidence"] if e["id"] in selected_set]

            ticket_id = existing["id"] if existing else f"tkt_{uuid.uuid4().hex[:10]}"

            if missing_parents or (simulate_fail_org and slug == simulate_fail_org):
                fail_status = "awaiting_parent_ref" if missing_parents else "failed"
                fail_reason = f"Missing parent ref from {', '.join(missing_parents)}" if missing_parents else "Simulated adapter failure"
                if existing:
                    conn.execute(
                        "UPDATE dispatched_tickets SET raw_status = ?, normalized_status = ?, payload_json = ?, updated_at = ? WHERE id = ?",
                        ("FAILED", fail_status, json.dumps(payload), now, ticket_id),
                    )
                else:
                    conn.execute(
                        """
                        INSERT INTO dispatched_tickets (
                            id, case_id, draft_id, org_slug, org_name, channel_type, external_ref,
                            raw_status, normalized_status, payload_json, attached_evidence_json,
                            withheld_evidence_json, first_response_due, resolution_due, sla_breached, dispatched_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'FAILED', ?, ?, ?, ?, ?, ?, 0, NULL, ?)
                        """,
                        (
                            ticket_id,
                            case_id,
                            d["id"],
                            slug,
                            profile["name"],
                            profile["channels"][0]["type"],
                            fail_status,
                            json.dumps(payload),
                            json.dumps(attached_evidence),
                            json.dumps(d["withheld_evidence"]),
                            first_due,
                            res_due,
                            now,
                        ),
                    )
                append_event(conn, case_id, "TICKET_DISPATCH_FAILED", "dispatcher", {"org_slug": slug, "reason": fail_reason})
                continue

            # Phase 2 strict validation AFTER parent reference injection
            ok_strict, strict_errs = validate_against_schema(payload, schema_obj, deferred_fields=None, phase="strict")
            if not ok_strict:
                raise ValueError(f"Post-injection strict schema validation failed for '{slug}': {'; '.join(strict_errs)}")

            channels = sorted(profile.get("channels", []), key=lambda c: c.get("priority", 99))
            primary_channel = channels[0]["type"] if channels else "sandbox_api"
            adapter = get_adapter(primary_channel)
            dispatch_result = adapter.create_ticket(
                {
                    **d,
                    "payload": payload,
                    "allowed_evidence": attached_evidence,
                },
                {
                    "profile": profile,
                    "case": case_dict,
                    "conn": conn,
                    "ticket_id": ticket_id,
                },
            )
            ext_ref = dispatch_result["external_ref"]
            parent_refs[slug] = ext_ref

            if existing:
                conn.execute(
                    """
                    UPDATE dispatched_tickets SET
                        external_ref = ?, raw_status = ?, normalized_status = ?, payload_json = ?,
                        attached_evidence_json = ?, dispatched_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        ext_ref,
                        dispatch_result["raw_status"],
                        dispatch_result["normalized_status"],
                        json.dumps(payload),
                        json.dumps(attached_evidence),
                        now,
                        now,
                        ticket_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO dispatched_tickets (
                        id, case_id, draft_id, org_slug, org_name, channel_type, external_ref,
                        raw_status, normalized_status, payload_json, attached_evidence_json,
                        withheld_evidence_json, first_response_due, resolution_due, sla_breached, dispatched_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                    """,
                    (
                        ticket_id,
                        case_id,
                        d["id"],
                        slug,
                        profile["name"],
                        primary_channel,
                        ext_ref,
                        dispatch_result["raw_status"],
                        dispatch_result["normalized_status"],
                        json.dumps(payload),
                        json.dumps(attached_evidence),
                        json.dumps(d["withheld_evidence"]),
                        first_due,
                        res_due,
                        now,
                        now,
                    ),
                )

            # Also emit shadow outbound records for secondary email/secure_link channels for demo visibility
            for sec in channels[1:]:
                sec_type = sec.get("type")
                if sec_type in ("email", "secure_link"):
                    sec_adapter = get_adapter(sec_type)
                    sec_adapter.create_ticket(
                        {
                            **d,
                            "payload": payload,
                            "allowed_evidence": attached_evidence,
                        },
                        {
                            "profile": profile,
                            "case": case_dict,
                            "conn": conn,
                            "ticket_id": ticket_id,
                        },
                    )

            append_event(
                conn,
                case_id,
                "TICKET_DISPATCHED",
                "dispatcher",
                {
                    "org_slug": slug,
                    "wave": wave,
                    "external_ref": ext_ref,
                    "channel": primary_channel,
                    "injected_parent_refs": {dep["as"]: payload.get(dep["as"]) for dep in d["depends_on"]},
                    "attached_categories": [e["category"] for e in attached_evidence],
                    "withheld_categories": [e["category"] for e in d["withheld_evidence"]],
                },
            )

    conn.execute("UPDATE cases SET status = 'ACTIVE', updated_at = ? WHERE id = ?", (utc_now_iso(), case_id))
    return get_case_tickets(conn, case_id)


def get_case_tickets(conn: sqlite3.Connection, case_id: str) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM dispatched_tickets WHERE case_id = ? ORDER BY rowid ASC",
        (case_id,),
    ).fetchall()
    return [
        {
            "id": r["id"],
            "case_id": r["case_id"],
            "draft_id": r["draft_id"],
            "org_slug": r["org_slug"],
            "org_name": r["org_name"],
            "channel_type": r["channel_type"],
            "external_ref": r["external_ref"],
            "raw_status": r["raw_status"],
            "normalized_status": r["normalized_status"],
            "payload": json.loads(r["payload_json"]),
            "attached_evidence": json.loads(r["attached_evidence_json"]),
            "withheld_evidence": json.loads(r["withheld_evidence_json"]),
            "first_response_due": r["first_response_due"],
            "resolution_due": r["resolution_due"],
            "sla_breached": bool(r["sla_breached"]),
            "dispatched_at": r["dispatched_at"],
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]


def apply_sandbox_action(
    conn: sqlite3.Connection,
    org_slug: str,
    case_id: str,
    action: str,
    note: str = "",
    question_prompt: str = "",
) -> dict[str, Any]:
    ticket = conn.execute(
        "SELECT * FROM dispatched_tickets WHERE case_id = ? AND org_slug = ?",
        (case_id, org_slug),
    ).fetchone()
    if not ticket:
        raise ValueError(f"Dispatched ticket not found for org '{org_slug}' in case '{case_id}'.")

    case_row = conn.execute("SELECT profile_snapshot_json FROM cases WHERE id = ?", (case_id,)).fetchone()
    snapshot = json.loads(case_row["profile_snapshot_json"])
    profile = snapshot[org_slug]["profile"]
    status_map = profile.get("status_map", {})

    action_to_norm = {
        "acknowledge": "acknowledged",
        "in_progress": "in_progress",
        "request_info": "needs_info",
        "resolve": "resolved",
        "reject": "rejected",
    }
    if action not in action_to_norm:
        raise ValueError(f"Unsupported sandbox action '{action}'.")

    norm_status = action_to_norm[action]
    raw_status = next((k for k, v in status_map.items() if v == norm_status), norm_status.upper())

    adapter = get_adapter(ticket["channel_type"])
    normalized_event = adapter.handle_webhook(
        {"raw_status": raw_status, "normalized_status": norm_status, "note": note, "question": question_prompt},
        {"profile": profile, "ticket": dict(ticket)},
    )

    now = utc_now_iso()
    conn.execute(
        "UPDATE dispatched_tickets SET raw_status = ?, normalized_status = ?, updated_at = ? WHERE id = ?",
        (normalized_event["raw_status"], normalized_event["normalized_status"], now, ticket["id"]),
    )

    append_event(
        conn,
        case_id,
        "STATUS_SYNCED",
        profile["name"],
        {
            "ticket_id": ticket["id"],
            "external_ref": ticket["external_ref"],
            "raw_status": normalized_event["raw_status"],
            "normalized_status": normalized_event["normalized_status"],
            "note": note,
        },
    )

    created_question = None
    if norm_status == "needs_info":
        prompt = question_prompt.strip() or (
            f"{profile['name']} requires one confirmation: please confirm whether the transaction "
            "or claim was initiated from your registered device."
        )
        q_id = f"q_{uuid.uuid4().hex[:10]}"
        conn.execute(
            """
            INSERT INTO questions (id, case_id, ticket_id, org_slug, org_name, prompt_text, answer_text, status, created_at, answered_at)
            VALUES (?, ?, ?, ?, ?, ?, NULL, 'open', ?, NULL)
            """,
            (q_id, case_id, ticket["id"], org_slug, profile["name"], prompt, now),
        )
        append_event(
            conn,
            case_id,
            "QUESTION_CREATED",
            profile["name"],
            {"question_id": q_id, "ticket_id": ticket["id"], "prompt": prompt},
        )
        created_question = {"id": q_id, "prompt_text": prompt, "status": "open"}

    # Check if all tickets resolved
    all_tickets = get_case_tickets(conn, case_id)
    if all_tickets and all(t["normalized_status"] == "resolved" for t in all_tickets):
        conn.execute("UPDATE cases SET status = 'RESOLVED', updated_at = ? WHERE id = ?", (now, case_id))
    else:
        conn.execute("UPDATE cases SET status = 'ACTIVE', updated_at = ? WHERE id = ?", (now, case_id))

    return {
        "ticket_id": ticket["id"],
        "org_slug": org_slug,
        "raw_status": normalized_event["raw_status"],
        "normalized_status": normalized_event["normalized_status"],
        "question": created_question,
    }


def answer_question(conn: sqlite3.Connection, question_id: str, answer_text: str) -> dict[str, Any]:
    q = conn.execute("SELECT * FROM questions WHERE id = ?", (question_id,)).fetchone()
    if not q:
        raise ValueError("Question not found.")

    consent = conn.execute(
        "SELECT relay_permitted FROM consent_records WHERE case_id = ? ORDER BY approved_at DESC LIMIT 1",
        (q["case_id"],),
    ).fetchone()
    relay_permitted = bool(consent["relay_permitted"]) if consent else True

    now = utc_now_iso()
    conn.execute(
        "UPDATE questions SET answer_text = ?, status = 'answered', answered_at = ? WHERE id = ?",
        (answer_text, now, question_id),
    )

    ticket = conn.execute("SELECT * FROM dispatched_tickets WHERE id = ?", (q["ticket_id"],)).fetchone()
    case_row = conn.execute("SELECT * FROM cases WHERE id = ?", (q["case_id"],)).fetchone()
    snapshot = json.loads(case_row["profile_snapshot_json"])
    profile = snapshot[q["org_slug"]]["profile"]

    in_prog_raw = next((k for k, v in profile.get("status_map", {}).items() if v == "in_progress"), "IN_PROGRESS")
    conn.execute(
        "UPDATE dispatched_tickets SET raw_status = ?, normalized_status = 'in_progress', updated_at = ? WHERE id = ?",
        (in_prog_raw, now, ticket["id"]),
    )

    adapter = get_adapter(ticket["channel_type"])
    if relay_permitted:
        adapter.send_message(
            ticket["external_ref"] or ticket["id"],
            {"question_id": question_id, "answer_text": answer_text},
            {"conn": conn, "case": dict(case_row), "ticket": dict(ticket), "profile": profile},
        )

    append_event(
        conn,
        q["case_id"],
        "ANSWER_RELAYED",
        "citizen",
        {
            "question_id": question_id,
            "target_org": q["org_slug"],
            "relay_permitted": relay_permitted,
            "relayed": relay_permitted,
            "answer_length": len(answer_text),
        },
    )

    return {"question_id": question_id, "status": "answered", "relayed_to": q["org_slug"] if relay_permitted else None}


def fast_forward_sla(conn: sqlite3.Connection, ticket_id: str) -> dict[str, Any]:
    ticket = conn.execute("SELECT * FROM dispatched_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not ticket:
        raise ValueError("Ticket not found.")

    case_row = conn.execute("SELECT * FROM cases WHERE id = ?", (ticket["case_id"],)).fetchone()
    snapshot = json.loads(case_row["profile_snapshot_json"])
    profile = snapshot[ticket["org_slug"]]["profile"]
    sla = profile.get("sla", {})
    escalate_to = sla.get("escalate_to", "nodal_officer")
    authority = sla.get("escalation_authority", f"{profile['name']} Nodal Officer")

    past_due = (datetime.now(timezone.utc) - timedelta(hours=2)).replace(microsecond=0).isoformat()
    now = utc_now_iso()
    conn.execute(
        "UPDATE dispatched_tickets SET first_response_due = ?, sla_breached = 1, updated_at = ? WHERE id = ?",
        (past_due, now, ticket_id),
    )

    existing_esc = conn.execute(
        "SELECT * FROM escalations WHERE ticket_id = ? AND status = 'draft'",
        (ticket_id,),
    ).fetchone()
    if existing_esc:
        return {
            "id": existing_esc["id"],
            "case_id": existing_esc["case_id"],
            "ticket_id": existing_esc["ticket_id"],
            "org_slug": existing_esc["org_slug"],
            "escalate_to": existing_esc["escalate_to"],
            "reason": existing_esc["reason"],
            "draft_payload": json.loads(existing_esc["draft_payload_json"]),
            "status": existing_esc["status"],
            "created_at": existing_esc["created_at"],
        }

    esc_id = f"esc_{uuid.uuid4().hex[:10]}"
    reason = f"First-response SLA ({sla.get('first_response_hours', 24)}h) breached without resolution on {ticket['external_ref']}."
    draft_payload = {
        "escalation_authority": authority,
        "escalate_to": escalate_to,
        "original_ticket_ref": ticket["external_ref"] or ticket["id"],
        "org_name": profile["name"],
        "breached_sla_hours": sla.get("first_response_hours", 24),
        "summary": reason,
        "requested_action": "Immediate supervisory review, freeze confirmation, and written turnaround timeline.",
    }
    conn.execute(
        """
        INSERT INTO escalations (id, case_id, ticket_id, org_slug, escalate_to, reason, draft_payload_json, status, created_at, approved_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, NULL)
        """,
        (esc_id, ticket["case_id"], ticket_id, ticket["org_slug"], escalate_to, reason, json.dumps(draft_payload), now),
    )
    append_event(
        conn,
        ticket["case_id"],
        "SLA_BREACHED",
        "sla_monitor",
        {"ticket_id": ticket_id, "external_ref": ticket["external_ref"], "escalation_draft_id": esc_id},
    )
    return {
        "id": esc_id,
        "case_id": ticket["case_id"],
        "ticket_id": ticket_id,
        "org_slug": ticket["org_slug"],
        "escalate_to": escalate_to,
        "reason": reason,
        "draft_payload": draft_payload,
        "status": "draft",
        "created_at": now,
    }


def approve_escalation(conn: sqlite3.Connection, case_id: str, escalation_id: str) -> dict[str, Any]:
    esc = conn.execute(
        "SELECT * FROM escalations WHERE id = ? AND case_id = ?",
        (escalation_id, case_id),
    ).fetchone()
    if not esc:
        raise ValueError("Escalation draft not found.")
    now = utc_now_iso()
    conn.execute(
        "UPDATE escalations SET status = 'approved_dispatched', approved_at = ? WHERE id = ?",
        (now, escalation_id),
    )
    conn.execute(
        "UPDATE dispatched_tickets SET raw_status = 'ESCALATED', normalized_status = 'escalated', updated_at = ? WHERE id = ?",
        (now, esc["ticket_id"]),
    )
    draft_payload = json.loads(esc["draft_payload_json"])
    conn.execute(
        """
        INSERT INTO outbound_logs (
            id, case_id, ticket_id, org_slug, channel_type, recipient,
            subject, body_html, body_json, pdf_path, receiver_token, token_expires_at, created_at
        ) VALUES (?, ?, ?, ?, 'escalation_notice', ?, ?, ?, ?, NULL, NULL, NULL, ?)
        """,
        (
            f"log_{uuid.uuid4().hex[:10]}",
            case_id,
            esc["ticket_id"],
            esc["org_slug"],
            draft_payload.get("escalation_authority", esc["escalate_to"]),
            f"[ESCALATION] SLA Breach Notice for {draft_payload.get('original_ticket_ref')}",
            f"<p>{html.escape(esc['reason'])}</p><pre>{html.escape(json.dumps(draft_payload, indent=2))}</pre>",
            json.dumps(draft_payload, indent=2),
            now,
        ),
    )
    append_event(
        conn,
        case_id,
        "ESCALATION_APPROVED",
        "citizen",
        {"escalation_id": escalation_id, "ticket_id": esc["ticket_id"], "escalate_to": esc["escalate_to"]},
    )
    return {"id": escalation_id, "status": "approved_dispatched", "ticket_id": esc["ticket_id"]}
