import json
import re
from typing import Any
from urllib import request as urllib_request

from pydantic import BaseModel, Field

from .config import FIXTURES_DIR, GEMINI_API_KEY, LLM_MODEL, USE_CACHED_AI
from .db import utc_now_iso


class CanonicalExtraction(BaseModel):
    issue_type: str = "scam_transfer"
    problem_summary: str
    requested_outcome: str
    identifiers: dict[str, Any] = Field(default_factory=dict)
    entities: list[str] = Field(default_factory=list)
    timeline: list[str] = Field(default_factory=list)


def load_scenarios() -> list[dict[str, Any]]:
    path = FIXTURES_DIR / "scenarios.json"
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    return data.get("scenarios", [])


def _extract_identifiers_first(raw_text: str) -> tuple[dict[str, Any], dict[str, str]]:
    """Extract non-PII financial/case identifiers before PII digit masking."""
    identifiers: dict[str, Any] = {}
    provenance: dict[str, str] = {}

    rrn_match = re.search(r"(?i)\b(?:rrn|utr|ref(?:erence)?)\s*[:#-]?\s*(\d{12})\b", raw_text)
    if rrn_match:
        identifiers["rrn"] = rrn_match.group(1)
        provenance["identifiers.rrn"] = "deterministic_regex"

    txn_match = re.search(r"(?i)\b(?:txn\s*id|transaction\s*id|upi\s*id)\s*[:#-]?\s*([A-Z0-9]{8,36})\b", raw_text)
    if txn_match:
        identifiers["upi_txn_id"] = txn_match.group(1)
        provenance["identifiers.upi_txn_id"] = "deterministic_regex"

    vpas = re.findall(r"\b([a-zA-Z0-9._-]+@[a-zA-Z]{2,}[a-zA-Z0-9.-]*)\b", raw_text)
    if vpas:
        suspect = next((v for v in vpas if "payeasy" not in v.lower()), vpas[0])
        payer = next((v for v in vpas if v != suspect), "user@payeasy")
        identifiers["vpa"] = suspect
        identifiers["payer_vpa"] = payer
        provenance["identifiers.vpa"] = "deterministic_regex"
        provenance["identifiers.payer_vpa"] = "deterministic_regex"

    amt_match = re.search(r"(?i)(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.\d{1,2})?)", raw_text)
    if amt_match:
        amt_clean = amt_match.group(1).replace(",", "")
        try:
            identifiers["amount_inr"] = float(amt_clean) if "." in amt_clean else int(amt_clean)
            provenance["identifiers.amount_inr"] = "deterministic_regex"
        except ValueError:
            pass

    acct_match = re.search(r"(?i)(?:account|acct|khate|khata|a/c)\s*(?:no\.?|number|ending|#)?\s*[:#-]?\s*(\d{4,18})\b", raw_text)
    if acct_match:
        identifiers["account_last4"] = acct_match.group(1)[-4:]
        provenance["identifiers.account_last4"] = "deterministic_regex"

    uhid_match = re.search(r"(?i)\buhid\s*[:#-]?\s*([A-Z0-9-]{4,24})\b", raw_text)
    if uhid_match:
        identifiers["uhid"] = uhid_match.group(1)
        provenance["identifiers.uhid"] = "deterministic_regex"

    claim_match = re.search(r"(?i)\bclaim\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{5,28})\b", raw_text)
    if claim_match:
        identifiers["claim_id"] = claim_match.group(1)
        provenance["identifiers.claim_id"] = "deterministic_regex"

    policy_match = re.search(r"(?i)\bpolicy\s*(?:no|number)?\s*[:#-]?\s*([A-Z0-9-]{5,28})\b", raw_text)
    if policy_match:
        identifiers["policy_number"] = policy_match.group(1)
        provenance["identifiers.policy_number"] = "deterministic_regex"

    order_match = re.search(r"(?i)\border\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b", raw_text)
    if order_match:
        identifiers["order_id"] = order_match.group(1)
        provenance["identifiers.order_id"] = "deterministic_regex"

    track_match = re.search(r"(?i)\b(?:tracking\s*(?:id|no)?|awb)\s*[:#-]?\s*([A-Z0-9-]{5,28})\b", raw_text)
    if track_match:
        identifiers["tracking_id"] = track_match.group(1)
        provenance["identifiers.tracking_id"] = "deterministic_regex"

    inv_match = re.search(r"(?i)\binvoice\s*(?:no|number)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b", raw_text)
    if inv_match:
        identifiers["invoice_number"] = inv_match.group(1)
        provenance["identifiers.invoice_number"] = "deterministic_regex"

    sub_match = re.search(r"(?i)\bsubscriber\s*(?:id|no)?\s*[:#-]?\s*([A-Z0-9-]{4,28})\b", raw_text)
    if sub_match:
        identifiers["subscriber_id"] = sub_match.group(1)
        provenance["identifiers.subscriber_id"] = "deterministic_regex"

    sku_match = re.search(r"(?i)\bsku\s*[:#-]?\s*([A-Z0-9-]{4,28})\b", raw_text)
    if sku_match:
        identifiers["item_sku"] = sku_match.group(1)
        provenance["identifiers.item_sku"] = "deterministic_regex"

    date_match = re.search(r"\b(20\d{2}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?)?)\b", raw_text)
    if date_match:
        identifiers["txn_timestamp"] = date_match.group(1)
        if "uhid" in identifiers:
            identifiers["admission_date"] = date_match.group(1)[:10]
        provenance["identifiers.txn_timestamp"] = "deterministic_regex"

    icd_match = re.search(r"\b(ICD-\d{1,2}-[A-Z0-9.]+)\b", raw_text)
    if icd_match:
        identifiers["icd_code"] = icd_match.group(1)
        provenance["identifiers.icd_code"] = "deterministic_regex"

    return identifiers, provenance


def mask_pii_locally(raw_text: str, preserved_rrn: str | None = None) -> tuple[str, list[dict[str, str]]]:
    """Mask Aadhaar, PAN, full bank accounts, and phone numbers without storing raw PII."""
    masked = raw_text
    report: list[dict[str, str]] = []

    def _add_report(field: str, redacted_preview: str, token: str, rule: str) -> None:
        report.append(
            {
                "field": field,
                "redacted_source": redacted_preview,
                "masked_token": token,
                "rule_applied": rule,
            }
        )

    # 1. PAN
    def _mask_pan(m: re.Match[str]) -> str:
        val = m.group(0)
        token = f"PAN-XXXXX{val[5:]}"
        _add_report("pan_card", f"*****{val[5:]}", token, "PAN masked before extraction boundary")
        return token

    masked = re.sub(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", _mask_pan, masked)

    # 2. Aadhaar (labeled or 4-4-4 spaced pattern, never colliding with 12-digit contiguous RRN)
    def _mask_aadhaar_labeled(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(1))
        if preserved_rrn and digits == preserved_rrn:
            return m.group(0)
        last4 = digits[-4:]
        token = f"AADHAAR-XXXX-XXXX-{last4}"
        _add_report("full_aadhaar", f"XXXX-XXXX-{last4}", token, "Aadhaar UID redacted (12-digit boundary)")
        return f"Aadhaar {token}"

    masked = re.sub(
        r"(?i)(?:aadhaar|aadhar|uid)\s*(?:no\.?|number|#)?\s*[:#-]?\s*(\d{4}[\s-]?\d{4}[\s-]?\d{4})\b",
        _mask_aadhaar_labeled,
        masked,
    )

    def _mask_aadhaar_spaced(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(0))
        last4 = digits[-4:]
        token = f"AADHAAR-XXXX-XXXX-{last4}"
        _add_report("full_aadhaar", f"XXXX-XXXX-{last4}", token, "Spaced 12-digit UID pattern masked")
        return token

    masked = re.sub(r"\b\d{4}[\s-]\d{4}[\s-]\d{4}\b", _mask_aadhaar_spaced, masked)

    # 3. Full bank account numbers (9-18 digits, preserving last 4 digits for routing)
    def _mask_account(m: re.Match[str]) -> str:
        prefix = m.group(1)
        acct = m.group(2)
        if preserved_rrn and acct == preserved_rrn:
            return m.group(0)
        last4 = acct[-4:]
        token = f"ACCT-LAST4-{last4}"
        _add_report("full_account_number", f"****{last4}", token, "Full bank account collapsed to trailing 4 digits")
        return f"{prefix}{token}"

    masked = re.sub(
        r"(?i)((?:account|acct|khate|khata|a/c)\s*(?:no\.?|number|#)?\s*[:#-]?\s*)(\d{9,18})\b",
        _mask_account,
        masked,
    )

    def _mask_long_digits(m: re.Match[str]) -> str:
        val = m.group(0)
        if preserved_rrn and val == preserved_rrn:
            return val
        last4 = val[-4:]
        token = f"AADHAAR-XXXX-XXXX-{last4}" if len(val) == 12 else f"ACCT-LAST4-{last4}"
        field = "full_aadhaar" if len(val) == 12 else "full_account_number"
        _add_report(field, f"****{last4}", token, "Unlabeled 12-18 digit numeric identifier masked")
        return token

    masked = re.sub(r"\b\d{12,18}\b", _mask_long_digits, masked)

    # 4. Indian mobile numbers (supports +91, 91, 0, and spaced/hyphenated formats)
    def _mask_phone(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(1))
        last4 = digits[-4:]
        token = f"+91-XXXXXX{last4}"
        _add_report("phone_number", f"XXXXXX{last4}", token, "Mobile number masked to last 4 digits")
        return token

    masked = re.sub(r"(?:(?:\+?91|0)[\s-]?)?\b([6-9]\d{4}[\s-]?\d{5})\b", _mask_phone, masked)

    return masked, report


def _classify_issue_type(text: str, identifiers: dict[str, Any]) -> str:
    low = text.lower()
    if any(k in low for k in ("cashless", "hospital", "tpa", "discharge", "uhid", "claim")) or "uhid" in identifiers:
        return "cashless_claim_hold"
    if any(k in low for k in ("parcel", "courier", "cracked", "damaged", "awb", "unboxing")) or "tracking_id" in identifiers:
        return "damaged_parcel"
    if any(k in low for k in ("roaming", "telecom", "billing", "invoice", "subscriber")) or "invoice_number" in identifiers:
        return "billing_dispute"
    if any(k in low for k in ("scam", "fraud", "tricked", "fasavnuk", "farzi", "impersonat", "cyber")):
        return "scam_transfer"
    return "upi_debited_not_credited"


def _match_scenario_fixture(raw_text: str, scenario_id: str | None = None) -> dict[str, Any] | None:
    scenarios = load_scenarios()
    normalized = re.sub(r"\s+", " ", raw_text).strip().lower()
    for sc in scenarios:
        if scenario_id and sc["id"] == scenario_id:
            return sc
        for lang_text in sc.get("texts", {}).values():
            if re.sub(r"\s+", " ", lang_text).strip().lower() == normalized:
                return sc
    return None


def _call_live_llm(masked_text: str, language: str) -> CanonicalExtraction | None:
    if not GEMINI_API_KEY:
        return None
    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{LLM_MODEL}:generateContent"
    )
    prompt = (
        "Extract structured dispute facts from the PII-masked citizen message below. "
        "Return strict JSON with keys: issue_type, problem_summary, requested_outcome, "
        "identifiers (object), entities (array of strings), timeline (array of strings). "
        f"Language hint: {language}. Message: {masked_text}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json"},
        }
    ).encode("utf-8")
    req = urllib_request.Request(
        endpoint,
        data=body,
        headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY},
        method="POST",
    )
    try:
        with urllib_request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        text_out = payload["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text_out)
        return CanonicalExtraction.model_validate(parsed)
    except Exception:
        return None


def compile_case(
    raw_text: str,
    language: str = "en",
    scenario_id: str | None = None,
) -> dict[str, Any]:
    regex_identifiers, regex_prov = _extract_identifiers_first(raw_text)
    masked_text, pii_report = mask_pii_locally(raw_text, preserved_rrn=regex_identifiers.get("rrn"))

    matched_fixture = _match_scenario_fixture(raw_text, scenario_id)
    ai_mode = "deterministic_local"
    canonical: dict[str, Any]
    provenance: dict[str, str] = {}

    if not USE_CACHED_AI:
        llm_result = _call_live_llm(masked_text, language)
        if llm_result is not None:
            ai_mode = "live_llm"
            merged_ids = {**llm_result.identifiers, **regex_identifiers}
            canonical = llm_result.model_dump()
            canonical["identifiers"] = merged_ids
            for key in ("issue_type", "problem_summary", "requested_outcome", "entities", "timeline"):
                provenance[key] = "ai_derived"
            for k in merged_ids:
                provenance[f"identifiers.{k}"] = regex_prov.get(f"identifiers.{k}", "ai_derived")
            return {
                "masked_text": masked_text,
                "pii_report": pii_report,
                "canonical": canonical,
                "field_provenance": provenance,
                "ai_mode": ai_mode,
            }

    if matched_fixture:
        ai_mode = "cached_fixture"
        fx = matched_fixture["cached_extraction"]
        merged_ids = {**fx.get("identifiers", {}), **regex_identifiers}
        canonical = {
            "issue_type": fx["issue_type"],
            "problem_summary": fx["problem_summary"],
            "requested_outcome": fx["requested_outcome"],
            "identifiers": merged_ids,
            "entities": fx.get("entities", []),
            "timeline": fx.get("timeline", []),
        }
        for key in ("issue_type", "problem_summary", "requested_outcome", "entities", "timeline"):
            provenance[key] = "ai_derived"
        for k in merged_ids:
            provenance[f"identifiers.{k}"] = regex_prov.get(f"identifiers.{k}", "ai_derived")
    else:
        issue_type = _classify_issue_type(raw_text, regex_identifiers)
        if "txn_timestamp" not in regex_identifiers:
            regex_identifiers["txn_timestamp"] = utc_now_iso()
            regex_prov["identifiers.txn_timestamp"] = "deterministic_regex"
        if "amount_inr" not in regex_identifiers:
            regex_identifiers["amount_inr"] = 1000
        summary_clean = masked_text.strip()
        if len(summary_clean) > 450:
            summary_clean = summary_clean[:447] + "..."
        canonical = {
            "issue_type": issue_type,
            "problem_summary": summary_clean,
            "requested_outcome": f"Investigate and resolve {issue_type.replace('_', ' ')} across matched organizations.",
            "identifiers": regex_identifiers,
            "entities": [],
            "timeline": [f"{utc_now_iso()}: Citizen intake submitted ({language})."],
        }
        provenance["issue_type"] = "ai_derived"
        provenance["problem_summary"] = "ai_derived"
        provenance["requested_outcome"] = "ai_derived"
        for k in regex_identifiers:
            provenance[f"identifiers.{k}"] = regex_prov.get(f"identifiers.{k}", "deterministic_regex")

    return {
        "masked_text": masked_text,
        "pii_report": pii_report,
        "canonical": canonical,
        "field_provenance": provenance,
        "ai_mode": ai_mode,
    }
