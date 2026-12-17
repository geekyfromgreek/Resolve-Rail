import hashlib
import json
import re
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .compiler import compile_case, load_scenarios
from .composer import (
    build_delegation_statement,
    compose_draft_payload,
    filter_evidence_by_policy,
    scrub_payload_values,
    validate_against_schema,
    validate_external_profile,
)
from .config import EVIDENCE_DIR, EXTERNAL_PACKS_DIR, USE_CACHED_AI
from .db import get_conn, init_db, utc_now_iso
from .dispatcher import (
    answer_question,
    apply_sandbox_action,
    approve_escalation,
    dispatch_case,
    fast_forward_sla,
    get_case_tickets,
)
from .ledger import (
    append_event,
    get_ledger_entries,
    restore_demo_tamper,
    simulate_tamper,
    verify_chain,
)
from .pdf_pack import build_user_forensic_pack
from .router import route_case
from .telemetry import get_dpdp_telemetry


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="ResolveRail Prototype API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PlanConfirmRequest(BaseModel):
    canonical: dict[str, Any]
    authorizing_user: str | None = None
    preferred_pack_id: str | None = None


class DraftPatchRequest(BaseModel):
    payload: dict[str, Any] | None = None
    selected_evidence: list[str] | None = None
    included: bool | None = None


class DispatchRequest(BaseModel):
    authorizing_user: str = "Demo Citizen"
    relay_permitted: bool = True
    simulate_fail_org: str | None = None


class AnswerQuestionRequest(BaseModel):
    answer_text: str = Field(..., min_length=1, max_length=2000)


class SandboxActionRequest(BaseModel):
    case_id: str
    action: str
    note: str = ""
    question_prompt: str = ""


class TamperRequest(BaseModel):
    action: str = Field("tamper", pattern="^(tamper|restore)$")


class HotSwapRequest(BaseModel):
    pack_name: str | None = None
    raw_profile: dict[str, Any] | None = None


class ReceiverRespondRequest(BaseModel):
    action: str = Field("acknowledge", pattern="^(acknowledge|in_progress|request_info|resolve|reject)$")
    note: str = Field("", max_length=1000)
    question_prompt: str = Field("", max_length=1000)


def _serialize_case(conn, case_id: str) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Case not found.")
    evidence_rows = conn.execute(
        "SELECT * FROM evidence_items WHERE case_id = ? ORDER BY created_at ASC",
        (case_id,),
    ).fetchall()
    draft_rows = conn.execute(
        "SELECT * FROM ticket_drafts WHERE case_id = ? ORDER BY wave ASC, org_slug ASC",
        (case_id,),
    ).fetchall()
    questions = conn.execute(
        "SELECT * FROM questions WHERE case_id = ? ORDER BY created_at DESC",
        (case_id,),
    ).fetchall()
    escalations = conn.execute(
        "SELECT * FROM escalations WHERE case_id = ? ORDER BY created_at DESC",
        (case_id,),
    ).fetchall()
    consent = conn.execute(
        "SELECT * FROM consent_records WHERE case_id = ? ORDER BY approved_at DESC LIMIT 1",
        (case_id,),
    ).fetchone()

    ledger_entries = get_ledger_entries(conn, case_id)
    verification = verify_chain(conn, case_id)

    return {
        "id": row["id"],
        "pack_id": row["pack_id"],
        "language": row["language"],
        "authorizing_user": row["authorizing_user"],
        "raw_text": row["raw_text"],
        "masked_text": row["masked_text"],
        "pii_report": json.loads(row["pii_report_json"]),
        "canonical": json.loads(row["canonical_json"]),
        "field_provenance": json.loads(row["field_provenance_json"]),
        "user_confirmed": bool(row["user_confirmed"]),
        "status": row["status"],
        "org_plan": json.loads(row["org_plan_json"]),
        "evidence": [dict(e) for e in evidence_rows],
        "drafts": [
            {
                "id": d["id"],
                "case_id": d["case_id"],
                "org_slug": d["org_slug"],
                "ticket_type": d["ticket_type"],
                "wave": int(d["wave"]),
                "depends_on": json.loads(d["depends_on_json"]),
                "payload": json.loads(d["payload_json"]),
                "allowed_evidence": json.loads(d["allowed_evidence_json"]),
                "withheld_evidence": json.loads(d["withheld_evidence_json"]),
                "selected_evidence": json.loads(d["selected_evidence_json"]),
                "schema_valid": bool(d["schema_valid"]),
                "validation_errors": json.loads(d["validation_errors_json"]),
                "delegation_statement": d["delegation_statement"],
                "included": bool(d["included"]),
                "updated_at": d["updated_at"],
            }
            for d in draft_rows
        ],
        "tickets": get_case_tickets(conn, case_id),
        "questions": [dict(q) for q in questions],
        "escalations": [
            {**dict(e), "draft_payload": json.loads(e["draft_payload_json"])}
            for e in escalations
        ],
        "consent": dict(consent) if consent else None,
        "ledger": ledger_entries,
        "ledger_verification": verification,
        "ai_mode": "cached_fixture" if USE_CACHED_AI else "live_llm",
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "use_cached_ai": USE_CACHED_AI}


@app.get("/api/scenarios")
def list_scenarios() -> dict[str, Any]:
    return {"scenarios": load_scenarios(), "use_cached_ai": USE_CACHED_AI}


@app.post("/api/cases")
async def create_case(
    raw_text: str = Form(...),
    language: str = Form("en"),
    authorizing_user: str = Form("Aarav Deshmukh"),
    scenario_id: str | None = Form(None),
    pack_id: str = Form("fintech_upi"),
    sample_attachments_json: str = Form("[]"),
    files: list[UploadFile] = File(default=[]),
) -> dict[str, Any]:
    if not raw_text.strip():
        raise HTTPException(status_code=400, detail="raw_text is required.")

    case_id = f"case_{uuid.uuid4().hex[:10]}"
    now = utc_now_iso()
    compiled = compile_case(raw_text=raw_text, language=language, scenario_id=scenario_id)

    evidence_records: list[dict[str, Any]] = []
    try:
        sample_attachments = json.loads(sample_attachments_json or "[]")
    except json.JSONDecodeError:
        sample_attachments = []

    for att in sample_attachments:
        ev_id = f"ev_{uuid.uuid4().hex[:10]}"
        seed_bytes = f"{att.get('filename','')}|{att.get('category','')}|{att.get('preview_note','')}".encode("utf-8")
        digest = hashlib.sha256(seed_bytes).hexdigest()
        evidence_records.append(
            {
                "id": ev_id,
                "case_id": case_id,
                "filename": att.get("filename", "evidence.bin"),
                "category": att.get("category", "payment_screenshot"),
                "mime_type": att.get("mime_type", "application/octet-stream"),
                "size_bytes": int(att.get("size_bytes", len(seed_bytes))),
                "sha256": digest,
                "storage_path": f"fixture://{ev_id}",
                "preview_note": att.get("preview_note", "Attached scenario evidence"),
                "created_at": now,
            }
        )

    MAX_UPLOAD_BYTES = 10 * 1024 * 1024
    for up in files:
        content = await up.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=f"Uploaded file '{up.filename}' exceeds 10 MB limit.")
        ev_id = f"ev_{uuid.uuid4().hex[:10]}"
        digest = hashlib.sha256(content).hexdigest()
        safe_name = Path(up.filename or "upload.bin").name
        out_file = EVIDENCE_DIR / f"{case_id}_{ev_id}_{safe_name}"
        out_file.write_bytes(content)
        category = _infer_category_from_filename(safe_name)
        evidence_records.append(
            {
                "id": ev_id,
                "case_id": case_id,
                "filename": safe_name,
                "category": category,
                "mime_type": up.content_type or "application/octet-stream",
                "size_bytes": len(content),
                "sha256": digest,
                "storage_path": str(out_file),
                "preview_note": f"User uploaded file ({len(content)} bytes)",
                "created_at": now,
            }
        )

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO cases (
                id, pack_id, language, authorizing_user, raw_text, masked_text,
                pii_report_json, canonical_json, field_provenance_json, user_confirmed,
                status, org_plan_json, profile_snapshot_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'COMPILED', '[]', '{}', ?, ?)
            """,
            (
                case_id,
                pack_id,
                language,
                authorizing_user,
                "[REDACTED_AT_BOUNDARY]",
                compiled["masked_text"],
                json.dumps(compiled["pii_report"]),
                json.dumps(compiled["canonical"]),
                json.dumps(compiled["field_provenance"]),
                now,
                now,
            ),
        )
        for ev in evidence_records:
            conn.execute(
                """
                INSERT INTO evidence_items (id, case_id, filename, category, mime_type, size_bytes, sha256, storage_path, preview_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ev["id"],
                    ev["case_id"],
                    ev["filename"],
                    ev["category"],
                    ev["mime_type"],
                    ev["size_bytes"],
                    ev["sha256"],
                    ev["storage_path"],
                    ev["preview_note"],
                    ev["created_at"],
                ),
            )
        append_event(
            conn,
            case_id,
            "CASE_SUBMITTED",
            authorizing_user,
            {
                "language": language,
                "evidence_sha256s": [{"filename": e["filename"], "sha256": e["sha256"]} for e in evidence_records],
            },
        )
        append_event(
            conn,
            case_id,
            "CASE_COMPILED",
            "compiler",
            {
                "ai_mode": compiled["ai_mode"],
                "pii_rules_triggered": [r["field"] for r in compiled["pii_report"]],
                "issue_type": compiled["canonical"].get("issue_type"),
            },
        )
        return _serialize_case(conn, case_id)


def _infer_category_from_filename(filename: str) -> str:
    low = filename.lower()
    if "aadhaar" in low or "aadhar" in low:
        return "full_aadhaar"
    if "pan" in low:
        return "pan_card"
    if "statement" in low or "bank" in low:
        return "statement_extract"
    if "chat" in low or "whatsapp" in low:
        return "merchant_chat"
    if "discharge" in low:
        return "discharge_summary"
    if "bill" in low:
        return "hospital_bill"
    if "preauth" in low:
        return "preauth_form"
    if "policy" in low:
        return "policy_schedule"
    if "unbox" in low or "damage" in low:
        return "unboxing_photo"
    if "label" in low or "awb" in low:
        return "packaging_label_photo"
    if "invoice" in low:
        return "tax_invoice"
    if "timeline" in low:
        return "forensic_timeline"
    return "payment_screenshot"


@app.get("/api/cases/{case_id}")
def get_case(case_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        return _serialize_case(conn, case_id)


@app.post("/api/cases/{case_id}/plan")
def confirm_and_plan(case_id: str, body: PlanConfirmRequest) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Case not found.")

        old_canonical = json.loads(row["canonical_json"])
        prov = json.loads(row["field_provenance_json"])
        new_canonical = body.canonical
        for k in ("issue_type", "problem_summary", "requested_outcome"):
            if new_canonical.get(k) != old_canonical.get(k):
                prov[k] = "user_edited"
        old_ids = old_canonical.get("identifiers", {})
        for ik, iv in (new_canonical.get("identifiers", {}) or {}).items():
            if iv != old_ids.get(ik):
                prov[f"identifiers.{ik}"] = "user_edited"

        auth_user = body.authorizing_user or row["authorizing_user"]
        now = utc_now_iso()
        conn.execute(
            """
            UPDATE cases SET
                canonical_json = ?, field_provenance_json = ?, authorizing_user = ?,
                user_confirmed = 1, status = 'CONFIRMED', updated_at = ?
            WHERE id = ?
            """,
            (json.dumps(new_canonical), json.dumps(prov), auth_user, now, case_id),
        )
        append_event(
            conn,
            case_id,
            "CASE_CONFIRMED",
            auth_user,
            {"issue_type": new_canonical.get("issue_type"), "identifiers": list((new_canonical.get("identifiers") or {}).keys())},
        )

        plan, snapshot = route_case(conn, new_canonical, preferred_pack_id=body.preferred_pack_id or row["pack_id"])
        conn.execute(
            """
            UPDATE cases SET org_plan_json = ?, profile_snapshot_json = ?, status = 'ROUTED', updated_at = ?
            WHERE id = ?
            """,
            (json.dumps(plan), json.dumps(snapshot), utc_now_iso(), case_id),
        )
        append_event(
            conn,
            case_id,
            "ORG_PLAN_COMPUTED",
            "router",
            {"orgs": [{"slug": p["org_slug"], "wave": p["wave"]} for p in plan]},
        )
        return _serialize_case(conn, case_id)


@app.post("/api/cases/{case_id}/drafts")
def compose_drafts(case_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Case not found.")
        if not row["user_confirmed"]:
            raise HTTPException(status_code=400, detail="Case must be confirmed before composing drafts.")

        plan = json.loads(row["org_plan_json"])
        snapshot = json.loads(row["profile_snapshot_json"])
        canonical = json.loads(row["canonical_json"])
        auth_user = row["authorizing_user"]
        evidence_rows = conn.execute("SELECT * FROM evidence_items WHERE case_id = ?", (case_id,)).fetchall()
        evidence = [dict(e) for e in evidence_rows]

        conn.execute("DELETE FROM ticket_drafts WHERE case_id = ?", (case_id,))
        now = utc_now_iso()
        manifest: list[dict[str, Any]] = []

        for step in plan:
            slug = step["org_slug"]
            snap = snapshot[slug]
            profile = snap["profile"]
            schema_obj = snap["schema"]

            payload = compose_draft_payload(profile, canonical)
            allowed, withheld = filter_evidence_by_policy(evidence, profile["evidence_policy"])
            selected_ids = [e["id"] for e in allowed]
            deferred = profile.get("deferred_fields", [])
            ok, errs = validate_against_schema(payload, schema_obj, deferred_fields=deferred, phase="pre_dispatch")
            delegation = build_delegation_statement(auth_user, profile["name"], profile["ticket_type"])

            draft_id = f"drf_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO ticket_drafts (
                    id, case_id, org_slug, ticket_type, wave, depends_on_json, payload_json,
                    allowed_evidence_json, withheld_evidence_json, selected_evidence_json,
                    schema_valid, validation_errors_json, delegation_statement, included, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    draft_id,
                    case_id,
                    slug,
                    profile["ticket_type"],
                    int(step["wave"]),
                    json.dumps(step["depends_on"]),
                    json.dumps(payload),
                    json.dumps(allowed),
                    json.dumps(withheld),
                    json.dumps(selected_ids),
                    1 if ok else 0,
                    json.dumps(errs),
                    delegation,
                    now,
                ),
            )
            manifest.append(
                {
                    "org_slug": slug,
                    "schema_valid": ok,
                    "allowed_categories": [e["category"] for e in allowed],
                    "withheld_categories": [e["category"] for e in withheld],
                }
            )

        conn.execute("UPDATE cases SET status = 'COMPOSED', updated_at = ? WHERE id = ?", (now, case_id))
        append_event(conn, case_id, "DRAFTS_COMPOSED", "composer", {"drafts": manifest})
        return _serialize_case(conn, case_id)


@app.patch("/api/drafts/{draft_id}")
def patch_draft(draft_id: str, body: DraftPatchRequest) -> dict[str, Any]:
    with get_conn() as conn:
        draft_row = conn.execute("SELECT * FROM ticket_drafts WHERE id = ?", (draft_id,)).fetchone()
        if not draft_row:
            raise HTTPException(status_code=404, detail="Draft not found.")

        case_row = conn.execute("SELECT * FROM cases WHERE id = ?", (draft_row["case_id"],)).fetchone()
        snapshot = json.loads(case_row["profile_snapshot_json"])
        snap = snapshot[draft_row["org_slug"]]
        profile = snap["profile"]
        schema_obj = snap["schema"]

        raw_payload = body.payload if body.payload is not None else json.loads(draft_row["payload_json"])
        payload = scrub_payload_values(raw_payload)
        allowed_evidence = json.loads(draft_row["allowed_evidence_json"])
        allowed_ids = {e["id"] for e in allowed_evidence}

        if body.selected_evidence is not None:
            for sid in body.selected_evidence:
                if sid not in allowed_ids:
                    raise HTTPException(
                        status_code=403,
                        detail=f"Evidence item '{sid}' is withheld by organization policy and cannot be attached.",
                    )
            selected = body.selected_evidence
        else:
            selected = json.loads(draft_row["selected_evidence_json"])

        included = body.included if body.included is not None else bool(draft_row["included"])
        deferred = profile.get("deferred_fields", [])
        ok, errs = validate_against_schema(payload, schema_obj, deferred_fields=deferred, phase="pre_dispatch")
        now = utc_now_iso()

        conn.execute(
            """
            UPDATE ticket_drafts SET
                payload_json = ?, selected_evidence_json = ?, included = ?,
                schema_valid = ?, validation_errors_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (json.dumps(payload), json.dumps(selected), 1 if included else 0, 1 if ok else 0, json.dumps(errs), now, draft_id),
        )
        if case_row["status"] == "APPROVED":
            conn.execute("UPDATE cases SET status = 'COMPOSED', updated_at = ? WHERE id = ?", (now, case_row["id"]))

        return _serialize_case(conn, case_row["id"])


@app.post("/api/cases/{case_id}/dispatch")
def dispatch_case_endpoint(case_id: str, body: DispatchRequest) -> dict[str, Any]:
    with get_conn() as conn:
        try:
            dispatch_case(
                conn,
                case_id=case_id,
                authorizing_user=body.authorizing_user,
                relay_permitted=body.relay_permitted,
                simulate_fail_org=body.simulate_fail_org,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return _serialize_case(conn, case_id)


@app.get("/api/cases/{case_id}/tickets")
def get_tickets_endpoint(case_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        return _serialize_case(conn, case_id)


@app.post("/api/questions/{q_id}/answer")
def answer_question_endpoint(q_id: str, body: AnswerQuestionRequest) -> dict[str, Any]:
    with get_conn() as conn:
        try:
            res = answer_question(conn, q_id, body.answer_text)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        q_row = conn.execute("SELECT case_id FROM questions WHERE id = ?", (q_id,)).fetchone()
        return {"result": res, "case": _serialize_case(conn, q_row["case_id"])}


@app.get("/api/sandbox/{org_slug}")
def get_sandbox_console(org_slug: str) -> dict[str, Any]:
    with get_conn() as conn:
        org_row = conn.execute("SELECT * FROM org_profiles WHERE slug = ?", (org_slug,)).fetchone()
        if not org_row:
            raise HTTPException(status_code=404, detail="Organization profile not found.")
        profile = json.loads(org_row["profile_json"])
        tickets = conn.execute(
            "SELECT * FROM dispatched_tickets WHERE org_slug = ? ORDER BY updated_at DESC",
            (org_slug,),
        ).fetchall()
        questions = conn.execute(
            "SELECT * FROM questions WHERE org_slug = ? ORDER BY created_at DESC",
            (org_slug,),
        ).fetchall()

        # Strictly project tickets: withheld_evidence is NEVER exposed in Sandbox Console
        projected_tickets = [
            {
                "id": t["id"],
                "case_id": t["case_id"],
                "org_slug": t["org_slug"],
                "org_name": t["org_name"],
                "external_ref": t["external_ref"],
                "raw_status": t["raw_status"],
                "normalized_status": t["normalized_status"],
                "payload": json.loads(t["payload_json"]),
                "attached_evidence": json.loads(t["attached_evidence_json"]),
                "dispatched_at": t["dispatched_at"],
                "updated_at": t["updated_at"],
            }
            for t in tickets
        ]
        return {
            "org": {
                "slug": profile["slug"],
                "name": profile["name"],
                "domain": profile["domain"],
                "sandbox_label": profile.get("sandbox_label", "Simulated Sandbox Portal (Non-Production)"),
                "ticket_type": profile["ticket_type"],
                "evidence_policy": profile["evidence_policy"],
                "status_map": profile["status_map"],
            },
            "tickets": projected_tickets,
            "questions": [dict(q) for q in questions],
        }


@app.post("/api/sandbox/{org_slug}/action")
def sandbox_action_endpoint(org_slug: str, body: SandboxActionRequest) -> dict[str, Any]:
    with get_conn() as conn:
        try:
            res = apply_sandbox_action(
                conn,
                org_slug=org_slug,
                case_id=body.case_id,
                action=body.action,
                note=body.note,
                question_prompt=body.question_prompt,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"result": res, "case": _serialize_case(conn, body.case_id)}


@app.post("/api/demo/sla-breach/{ticket_id}")
def demo_sla_breach(ticket_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        try:
            esc = fast_forward_sla(conn, ticket_id)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        return {"escalation": esc, "case": _serialize_case(conn, esc["case_id"])}


@app.post("/api/cases/{case_id}/escalations/{esc_id}/approve")
def approve_escalation_endpoint(case_id: str, esc_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        try:
            res = approve_escalation(conn, case_id, esc_id)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        return {"result": res, "case": _serialize_case(conn, case_id)}


def _require_case_exists(conn, case_id: str) -> None:
    if not conn.execute("SELECT 1 FROM cases WHERE id = ?", (case_id,)).fetchone():
        raise HTTPException(status_code=404, detail="Case not found.")


@app.get("/api/cases/{case_id}/ledger")
def get_ledger_endpoint(case_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        _require_case_exists(conn, case_id)
        return {
            "entries": get_ledger_entries(conn, case_id),
            "verification": verify_chain(conn, case_id),
        }


@app.post("/api/cases/{case_id}/ledger/verify")
def verify_ledger_endpoint(case_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        _require_case_exists(conn, case_id)
        return verify_chain(conn, case_id)


@app.post("/api/demo/ledger-tamper/{case_id}")
def tamper_ledger_endpoint(case_id: str, body: TamperRequest) -> dict[str, Any]:
    with get_conn() as conn:
        _require_case_exists(conn, case_id)
        try:
            if body.action == "restore":
                ver = restore_demo_tamper(conn, case_id)
            else:
                ver = simulate_tamper(conn, case_id)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"verification": ver, "entries": get_ledger_entries(conn, case_id)}


@app.get("/api/cases/{case_id}/forensic-pack.pdf")
def download_forensic_pdf(case_id: str):
    with get_conn() as conn:
        case_data = _serialize_case(conn, case_id)
        pdf_path = build_user_forensic_pack(
            case=case_data,
            tickets=case_data["tickets"],
            ledger_entries=case_data["ledger"],
            verification=case_data["ledger_verification"],
        )
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"ResolveRail_Forensic_Pack_{case_id}.pdf",
    )


@app.get("/api/orgs")
def list_orgs() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM org_profiles ORDER BY is_builtin DESC, pack_id ASC, slug ASC").fetchall()
        packs = []
        if EXTERNAL_PACKS_DIR.exists():
            for pf in sorted(EXTERNAL_PACKS_DIR.glob("*.json")):
                pdata = json.loads(pf.read_text(encoding="utf-8"))
                packs.append(
                    {
                        "pack_id": pdata["pack_id"],
                        "pack_name": pdata["pack_name"],
                        "description": pdata["description"],
                        "org_slugs": [o["slug"] for o in pdata.get("orgs", [])],
                    }
                )
        return {
            "orgs": [
                {
                    "slug": r["slug"],
                    "pack_id": r["pack_id"],
                    "name": r["name"],
                    "domain": r["domain"],
                    "is_builtin": bool(r["is_builtin"]),
                    "active": bool(r["active"]),
                    "profile": json.loads(r["profile_json"]),
                    "schema": json.loads(r["schema_json"]),
                }
                for r in rows
            ],
            "external_packs": packs,
        }


@app.post("/api/orgs/hotswap")
def hotswap_orgs(body: HotSwapRequest) -> dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        if body.pack_name:
            if not re.fullmatch(r"[a-z0-9_]{2,64}", body.pack_name):
                raise HTTPException(status_code=400, detail="Invalid pack_name format.")
            pack_file = (EXTERNAL_PACKS_DIR / f"{body.pack_name}.json").resolve()
            if not pack_file.is_relative_to(EXTERNAL_PACKS_DIR.resolve()):
                raise HTTPException(status_code=400, detail="Invalid pack path.")
            if not pack_file.exists():
                for cand in EXTERNAL_PACKS_DIR.glob("*.json"):
                    data = json.loads(cand.read_text(encoding="utf-8"))
                    if data.get("pack_id") == body.pack_name:
                        pack_file = cand
                        break
            if not pack_file.exists():
                raise HTTPException(status_code=404, detail=f"External pack '{body.pack_name}' not found.")

            pack_data = json.loads(pack_file.read_text(encoding="utf-8"))
            loaded_slugs: list[str] = []
            for prof in pack_data.get("orgs", []):
                try:
                    schema_obj = validate_external_profile(prof, allow_overwrite=False)
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc))
                conn.execute(
                    """
                    INSERT INTO org_profiles (slug, pack_id, name, domain, is_builtin, active, profile_json, schema_json, updated_at)
                    VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?)
                    ON CONFLICT(slug) DO UPDATE SET
                        pack_id = excluded.pack_id,
                        name = excluded.name,
                        domain = excluded.domain,
                        active = 1,
                        profile_json = excluded.profile_json,
                        schema_json = excluded.schema_json,
                        updated_at = excluded.updated_at
                    """,
                    (
                        prof["slug"],
                        prof["pack_id"],
                        prof["name"],
                        prof["domain"],
                        json.dumps(prof),
                        json.dumps(schema_obj),
                        now,
                    ),
                )
                loaded_slugs.append(prof["slug"])
            return {"status": "loaded", "pack_id": pack_data["pack_id"], "loaded_orgs": loaded_slugs}

        if body.raw_profile:
            try:
                schema_obj = validate_external_profile(body.raw_profile, allow_overwrite=False)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))
            prof = body.raw_profile
            conn.execute(
                """
                INSERT INTO org_profiles (slug, pack_id, name, domain, is_builtin, active, profile_json, schema_json, updated_at)
                VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?)
                ON CONFLICT(slug) DO UPDATE SET
                    pack_id = excluded.pack_id,
                    name = excluded.name,
                    domain = excluded.domain,
                    active = 1,
                    profile_json = excluded.profile_json,
                    schema_json = excluded.schema_json,
                    updated_at = excluded.updated_at
                """,
                (
                    prof["slug"],
                    prof["pack_id"],
                    prof["name"],
                    prof["domain"],
                    json.dumps(prof),
                    json.dumps(schema_obj),
                    now,
                ),
            )
            return {"status": "loaded", "pack_id": prof["pack_id"], "loaded_orgs": [prof["slug"]]}

        raise HTTPException(status_code=400, detail="Provide pack_name or raw_profile.")


@app.get("/api/outbound")
def list_outbound_logs() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM outbound_logs ORDER BY created_at DESC LIMIT 100").fetchall()
        return {"logs": [dict(r) for r in rows]}


@app.get("/api/receiver/{token}")
def get_receiver_portal(token: str) -> dict[str, Any]:
    with get_conn() as conn:
        log = conn.execute("SELECT * FROM outbound_logs WHERE receiver_token = ?", (token,)).fetchone()
        if not log:
            raise HTTPException(status_code=404, detail="Secure receiver link not found or expired.")
        if log["token_expires_at"] and utc_now_iso() > log["token_expires_at"]:
            raise HTTPException(status_code=410, detail="Secure receiver link has expired.")
        ticket = conn.execute("SELECT * FROM dispatched_tickets WHERE id = ?", (log["ticket_id"],)).fetchone()
        if not ticket:
            raise HTTPException(status_code=404, detail="Associated ticket not found.")
        return {
            "token": token,
            "expires_at": log["token_expires_at"],
            "ticket": {
                "id": ticket["id"],
                "case_id": ticket["case_id"],
                "org_slug": ticket["org_slug"],
                "org_name": ticket["org_name"],
                "external_ref": ticket["external_ref"],
                "raw_status": ticket["raw_status"],
                "normalized_status": ticket["normalized_status"],
                "payload": json.loads(ticket["payload_json"]),
                "attached_evidence": json.loads(ticket["attached_evidence_json"]),
                "dispatched_at": ticket["dispatched_at"],
            },
        }


@app.post("/api/receiver/{token}/respond")
def respond_via_receiver_link(token: str, body: ReceiverRespondRequest) -> dict[str, Any]:
    with get_conn() as conn:
        log = conn.execute("SELECT * FROM outbound_logs WHERE receiver_token = ?", (token,)).fetchone()
        if not log:
            raise HTTPException(status_code=404, detail="Secure receiver link not found.")
        if log["token_expires_at"] and utc_now_iso() > log["token_expires_at"]:
            raise HTTPException(status_code=410, detail="Secure receiver link has expired.")
        try:
            res = apply_sandbox_action(
                conn,
                org_slug=log["org_slug"],
                case_id=log["case_id"],
                action=body.action,
                note=body.note,
                question_prompt=body.question_prompt,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"result": res}


@app.get("/api/telemetry")
def telemetry_endpoint() -> dict[str, Any]:
    with get_conn() as conn:
        return get_dpdp_telemetry(conn)
