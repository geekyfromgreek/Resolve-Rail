import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["USE_CACHED_AI"] = "true"
os.environ["ENABLE_TAMPER_DEMO"] = "true"

from backend import config, db, main  # noqa: E402


@pytest.fixture()
def client(tmp_path: Path):
    test_db = tmp_path / "test_resolverail.db"
    config.DB_PATH = test_db
    db.DB_PATH = test_db
    db.init_db(test_db)
    with TestClient(main.app) as c:
        yield c


def test_pii_masking_non_collision_and_last4(client: TestClient):
    resp = client.post(
        "/api/cases",
        data={
            "raw_text": (
                "On 2026-12-17T09:14:00+05:30 Rs 24500 debited from account 5010023489014821 "
                "via PayEasy UPI Txn ID PE2026121709142288 RRN 634918274512 to scammer@okaxis. "
                "Aadhaar 4821 9034 7712, PAN ABCDE1234F, phone 9820145678."
            ),
            "language": "en",
            "authorizing_user": "Aarav Deshmukh",
        },
    )
    assert resp.status_code == 200, resp.text
    case = resp.json()

    # RRN must remain intact and NOT be masked as Aadhaar
    assert case["canonical"]["identifiers"]["rrn"] == "634918274512"
    assert case["canonical"]["identifiers"]["account_last4"] == "4821"
    assert "634918274512" in case["masked_text"]

    # Full PII must be masked and never stored in raw_preview inside pii_report
    assert "4821 9034 7712" not in case["masked_text"]
    assert "5010023489014821" not in case["masked_text"]
    assert "ABCDE1234F" not in case["masked_text"]
    assert "9820145678" not in case["masked_text"]
    assert "ACCT-LAST4-4821" in case["masked_text"]

    report_json = json.dumps(case["pii_report"])
    assert "5010023489014821" not in report_json
    assert "4821 9034 7712" not in report_json
    assert "ABCDE1234F" not in report_json


def test_full_hero_workflow_schema_gate_disclosure_and_tamper(client: TestClient):
    scenarios = client.get("/api/scenarios").json()["scenarios"]
    hero = next(s for s in scenarios if s["id"] == "hero_upi_scam")

    # 1. Submit + Compile (Marathi text test!)
    c_resp = client.post(
        "/api/cases",
        data={
            "raw_text": hero["texts"]["mr"],
            "language": "mr",
            "authorizing_user": hero["authorizing_user"],
            "scenario_id": hero["id"],
            "pack_id": hero["pack_id"],
            "sample_attachments_json": json.dumps(hero["sample_attachments"]),
        },
    )
    assert c_resp.status_code == 200
    case = c_resp.json()
    case_id = case["id"]

    # 2. Confirm & Route
    p_resp = client.post(
        f"/api/cases/{case_id}/plan",
        json={"canonical": case["canonical"], "authorizing_user": hero["authorizing_user"]},
    )
    assert p_resp.status_code == 200
    planned = p_resp.json()
    waves = {item["org_slug"]: item["wave"] for item in planned["org_plan"]}
    assert waves["payeasy"] == 1
    assert waves["northfield_bank"] == 2
    assert waves["cyber_intake"] == 3

    # 3. Compose Drafts (Two-phase schema validation must pass pre-dispatch)
    d_resp = client.post(f"/api/cases/{case_id}/drafts")
    assert d_resp.status_code == 200
    drafted = d_resp.json()
    assert len(drafted["drafts"]) == 3
    assert all(d["schema_valid"] for d in drafted["drafts"])

    # Verify default-deny selective disclosure
    payeasy_draft = next(d for d in drafted["drafts"] if d["org_slug"] == "payeasy")
    bank_draft = next(d for d in drafted["drafts"] if d["org_slug"] == "northfield_bank")

    assert "aadhaar_kyc_copy.pdf" in [w["filename"] for w in payeasy_draft["withheld_evidence"]]
    assert "northfield_mini_statement.pdf" in [w["filename"] for w in payeasy_draft["withheld_evidence"]]
    assert "scammer_whatsapp_chat.pdf" in [w["filename"] for w in bank_draft["withheld_evidence"]]

    # Attempting to attach a denied item via PATCH must return 403
    denied_id = next(w["id"] for w in bank_draft["withheld_evidence"] if w["category"] == "merchant_chat")
    bad_ev = client.patch(
        f"/api/drafts/{bank_draft['id']}",
        json={"selected_evidence": bank_draft["selected_evidence"] + [denied_id]},
    )
    assert bad_ev.status_code == 403

    # Corrupting required field must fail schema_valid and block dispatch
    bad_payload = dict(payeasy_draft["payload"])
    bad_payload["amount_inr"] = -5
    invalid_patch = client.patch(f"/api/drafts/{payeasy_draft['id']}", json={"payload": bad_payload})
    assert invalid_patch.status_code == 200
    p_after = next(d for d in invalid_patch.json()["drafts"] if d["id"] == payeasy_draft["id"])
    assert p_after["schema_valid"] is False

    blocked_dispatch = client.post(
        f"/api/cases/{case_id}/dispatch",
        json={"authorizing_user": hero["authorizing_user"], "relay_permitted": True},
    )
    assert blocked_dispatch.status_code == 400

    # Restore valid payload
    good_payload = dict(payeasy_draft["payload"])
    good_payload["amount_inr"] = 24500
    client.patch(f"/api/drafts/{payeasy_draft['id']}", json={"payload": good_payload})

    # 4. Approve & Dispatch -> verify Wave 1 ref injected into Wave 2 & 3
    disp = client.post(
        f"/api/cases/{case_id}/dispatch",
        json={"authorizing_user": hero["authorizing_user"], "relay_permitted": True},
    )
    assert disp.status_code == 200, disp.text
    dispatched = disp.json()
    tickets = {t["org_slug"]: t for t in dispatched["tickets"]}

    pay_ref = tickets["payeasy"]["external_ref"]
    bank_ref = tickets["northfield_bank"]["external_ref"]
    assert pay_ref.startswith("PAY-")
    assert bank_ref.startswith("NFB-")
    assert tickets["northfield_bank"]["payload"]["upi_app_ticket_ref"] == pay_ref
    assert tickets["cyber_intake"]["payload"]["upi_app_ticket_ref"] == pay_ref
    assert tickets["cyber_intake"]["payload"]["bank_ticket_ref"] == bank_ref

    # Sandbox console projection must never contain denied evidence
    bank_console = client.get("/api/sandbox/northfield_bank").json()
    bank_tkt = next(t for t in bank_console["tickets"] if t["case_id"] == case_id)
    assert "withheld_evidence" not in bank_tkt
    assert all(ev["category"] != "merchant_chat" for ev in bank_tkt["attached_evidence"])

    # 5. Sandbox Needs-Info -> Unified Relay -> Resolve
    q_act = client.post(
        "/api/sandbox/northfield_bank/action",
        json={"case_id": case_id, "action": "request_info", "question_prompt": "Confirm device IMEI ownership."},
    )
    assert q_act.status_code == 200
    q_id = q_act.json()["result"]["question"]["id"]

    ans = client.post(f"/api/questions/{q_id}/answer", json={"answer_text": "Confirmed, initiated from my primary phone."})
    assert ans.status_code == 200
    assert ans.json()["case"]["questions"][0]["status"] == "answered"

    # 6. SLA Fast-Forward creates draft escalation (not auto-sent), then User approves
    sla_resp = client.post(f"/api/demo/sla-breach/{tickets['northfield_bank']['id']}")
    assert sla_resp.status_code == 200
    esc = sla_resp.json()["escalation"]
    assert esc["status"] == "draft"

    esc_app = client.post(f"/api/cases/{case_id}/escalations/{esc['id']}/approve")
    assert esc_app.status_code == 200
    esc_tkt = next(t for t in esc_app.json()["case"]["tickets"] if t["org_slug"] == "northfield_bank")
    assert esc_tkt["normalized_status"] == "escalated"

    # 7. Ledger Verification, Tamper Simulation, and Restore
    ver_ok = client.post(f"/api/cases/{case_id}/ledger/verify").json()
    assert ver_ok["valid"] is True
    assert ver_ok["checked_count"] >= 7

    tamper = client.post(f"/api/demo/ledger-tamper/{case_id}", json={"action": "tamper"}).json()
    assert tamper["verification"]["valid"] is False
    assert tamper["verification"]["broken_at_seq"] is not None

    restore = client.post(f"/api/demo/ledger-tamper/{case_id}", json={"action": "restore"}).json()
    assert restore["verification"]["valid"] is True

    # 8. Forensic PDF Pack download works and is valid PDF bytes
    pdf_resp = client.get(f"/api/cases/{case_id}/forensic-pack.pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")


def test_hotswap_security_and_zero_code_routing(client: TestClient):
    # Reject malicious external $ref
    bad_prof = {
        "slug": "evil_org",
        "pack_id": "evil_pack",
        "name": "Evil Org",
        "domain": "test",
        "channels": [{"type": "sandbox_api", "priority": 1}],
        "ticket_type": "evil.ticket.v1",
        "schema_definition": {
            "type": "object",
            "properties": {"x": {"$ref": "http://169.254.169.254/latest/meta-data"}},
        },
        "triggers": {"identifiers": ["order_id"], "issue_types": ["damaged_parcel"]},
        "required_fields": ["x"],
        "field_mapping": {"x": {"source": "literal", "default": "ok"}},
        "evidence_policy": {"allow": ["unboxing_photo"], "deny": ["full_aadhaar"]},
        "sla": {"first_response_hours": 12, "resolution_hours": 24, "escalate_to": "nodal"},
        "status_map": {"OPEN": "submitted"},
    }
    bad_res = client.post("/api/orgs/hotswap", json={"raw_profile": bad_prof})
    assert bad_res.status_code == 400

    # Reject overwriting built-in org
    overwrite_prof = dict(bad_prof)
    overwrite_prof["slug"] = "payeasy"
    overwrite_prof["schema_definition"] = {"type": "object", "properties": {"x": {"type": "string"}}}
    ov_res = client.post("/api/orgs/hotswap", json={"raw_profile": overwrite_prof})
    assert ov_res.status_code == 400

    # Valid external hot-swap: parcel_courier_pack
    hs = client.post("/api/orgs/hotswap", json={"pack_name": "parcel_courier_pack"})
    assert hs.status_code == 200
    assert set(hs.json()["loaded_orgs"]) == {"aurora_marketplace", "swifttrack_courier"}

    # Route and compose damaged parcel scenario with zero Python code changes
    scenarios = client.get("/api/scenarios").json()["scenarios"]
    parcel = next(s for s in scenarios if s["id"] == "hotswap_damaged_parcel")
    c_resp = client.post(
        "/api/cases",
        data={
            "raw_text": parcel["texts"]["en"],
            "language": "en",
            "authorizing_user": parcel["authorizing_user"],
            "scenario_id": parcel["id"],
            "pack_id": parcel["pack_id"],
            "sample_attachments_json": json.dumps(parcel["sample_attachments"]),
        },
    )
    assert c_resp.status_code == 200
    cid = c_resp.json()["id"]
    client.post(f"/api/cases/{cid}/plan", json={"canonical": c_resp.json()["canonical"]})
    drafts = client.post(f"/api/cases/{cid}/drafts").json()["drafts"]
    slugs = {d["org_slug"] for d in drafts}
    assert slugs == {"aurora_marketplace", "swifttrack_courier"}
    assert all(d["schema_valid"] for d in drafts)


def test_dpdp_telemetry_k_anonymity_suppression(client: TestClient):
    tel = client.get("/api/telemetry").json()
    assert tel["k_threshold"] == 5
    assert tel["pii_exposed"] is False
    small_bucket = next(b for b in tel["buckets"] if b["bucket_id"] == "ecommerce_logistics")
    assert small_bucket["suppressed"] is True
    assert small_bucket["avg_resolution_hours"] is None


def test_partial_failure_idempotent_retry_and_secure_link(client: TestClient):
    scenarios = client.get("/api/scenarios").json()["scenarios"]
    health = next(s for s in scenarios if s["id"] == "healthtech_cashless")

    c_resp = client.post(
        "/api/cases",
        data={
            "raw_text": health["texts"]["en"],
            "language": "en",
            "authorizing_user": health["authorizing_user"],
            "scenario_id": health["id"],
            "pack_id": health["pack_id"],
            "sample_attachments_json": json.dumps(health["sample_attachments"]),
        },
    )
    assert c_resp.status_code == 200
    cid = c_resp.json()["id"]
    client.post(f"/api/cases/{cid}/plan", json={"canonical": c_resp.json()["canonical"]})
    client.post(f"/api/cases/{cid}/drafts")

    # Simulate Wave 2 (medlink_tpa) failure on initial dispatch
    disp1 = client.post(
        f"/api/cases/{cid}/dispatch",
        json={"authorizing_user": health["authorizing_user"], "relay_permitted": True, "simulate_fail_org": "medlink_tpa"},
    ).json()
    t_map1 = {t["org_slug"]: t for t in disp1["tickets"]}
    hosp_ref_1 = t_map1["city_care_hospital"]["external_ref"]
    assert hosp_ref_1.startswith("HOSP-")
    assert t_map1["medlink_tpa"]["normalized_status"] == "failed"
    assert t_map1["shield_health_insurer"]["normalized_status"] == "awaiting_parent_ref"

    # Retry dispatch cleanly: Wave 1 ref must NOT be regenerated/duplicated
    disp2 = client.post(
        f"/api/cases/{cid}/dispatch",
        json={"authorizing_user": health["authorizing_user"], "relay_permitted": True},
    ).json()
    t_map2 = {t["org_slug"]: t for t in disp2["tickets"]}
    assert t_map2["city_care_hospital"]["external_ref"] == hosp_ref_1
    assert t_map2["medlink_tpa"]["payload"]["hospital_ticket_ref"] == hosp_ref_1
    assert t_map2["shield_health_insurer"]["payload"]["tpa_preauth_ref"] == t_map2["medlink_tpa"]["external_ref"]

    # Check Secure Receiver Link outbound log works
    outbound = client.get("/api/outbound").json()["logs"]
    sec_log = next(l for l in outbound if l["case_id"] == cid and l["channel_type"] == "secure_link")
    rec_get = client.get(f"/api/receiver/{sec_log['receiver_token']}")
    assert rec_get.status_code == 200
    assert rec_get.json()["ticket"]["org_slug"] == "city_care_hospital"

    rec_post = client.post(
        f"/api/receiver/{sec_log['receiver_token']}/respond",
        json={"action": "acknowledge", "note": "Clinical packet queued at billing desk."},
    )
    assert rec_post.status_code == 200
    assert rec_post.json()["result"]["normalized_status"] == "acknowledged"
