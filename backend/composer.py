import copy
import json
import re
from typing import Any

import jsonschema
from jsonschema import Draft202012Validator
from referencing import Registry

from .config import META_SCHEMA_PATH

BUILTIN_PROTECTED_SLUGS = {
    "payeasy",
    "northfield_bank",
    "cyber_intake",
    "city_care_hospital",
    "medlink_tpa",
    "shield_health_insurer",
}

MAX_SCHEMA_BYTES = 32768
MAX_SCHEMA_DEPTH = 8
MAX_REGEX_LEN = 160


def _assert_safe_schema(schema: Any, depth: int = 0) -> None:
    if depth > MAX_SCHEMA_DEPTH:
        raise ValueError("JSON Schema exceeds maximum nesting depth.")
    if depth == 0:
        raw = json.dumps(schema)
        if len(raw) > MAX_SCHEMA_BYTES:
            raise ValueError("JSON Schema exceeds maximum byte size.")
    if isinstance(schema, dict):
        if "$ref" in schema:
            ref_val = str(schema["$ref"])
            if not ref_val.startswith("#"):
                raise ValueError(f"External $ref is prohibited for security: {ref_val}")
        if "pattern" in schema and len(str(schema["pattern"])) > MAX_REGEX_LEN:
            raise ValueError("Regex pattern inside schema exceeds maximum length.")
        for v in schema.values():
            _assert_safe_schema(v, depth + 1)
    elif isinstance(schema, list):
        for item in schema:
            _assert_safe_schema(item, depth + 1)


def validate_against_schema(
    payload: dict[str, Any],
    schema_obj: dict[str, Any],
    deferred_fields: list[str] | None = None,
    phase: str = "pre_dispatch",
) -> tuple[bool, list[str]]:
    """
    Two-phase JSON Schema validation:
    - phase == 'pre_dispatch': strips deferred_fields (system-injected parent refs) from required
      while preserving type checks if user supplies them.
    - phase == 'strict': enforces 100% of required fields after parent reference injection.
    """
    _assert_safe_schema(schema_obj)
    effective_schema = copy.deepcopy(schema_obj)
    if phase == "pre_dispatch" and deferred_fields:
        req = effective_schema.get("required", [])
        effective_schema["required"] = [f for f in req if f not in set(deferred_fields)]
        for df in deferred_fields:
            if df in payload and payload[df] in (None, ""):
                payload = {k: v for k, v in payload.items() if k != df}

    # Empty registry blocks any external network/file $ref resolution
    validator = Draft202012Validator(effective_schema, registry=Registry())
    errors = sorted(validator.iter_errors(payload), key=lambda e: list(e.path))
    messages = [
        f"{'.'.join(str(p) for p in err.path) or 'root'}: {err.message}"
        for err in errors
    ]
    return (len(messages) == 0, messages)


def validate_external_profile(profile: dict[str, Any], allow_overwrite: bool = False) -> dict[str, Any]:
    meta_schema = json.loads(META_SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(meta_schema, registry=Registry())
    errs = list(validator.iter_errors(profile))
    if errs:
        raise ValueError("; ".join(e.message for e in errs))

    slug = profile["slug"]
    if not allow_overwrite and slug in BUILTIN_PROTECTED_SLUGS:
        raise ValueError(f"Built-in org slug '{slug}' cannot be overwritten by external upload.")

    schema_obj = profile.get("schema_definition")
    if not isinstance(schema_obj, dict):
        raise ValueError("External Org Profile must include an inline 'schema_definition' JSON Schema object.")
    _assert_safe_schema(schema_obj)
    Draft202012Validator.check_schema(schema_obj)

    schema_req = set(schema_obj.get("required", []))
    prof_req = set(profile.get("required_fields", []))
    if not prof_req.issubset(schema_req | set(schema_obj.get("properties", {}).keys())):
        raise ValueError("Profile required_fields must correspond to properties defined in schema_definition.")

    for ch in profile.get("channels", []):
        if ch.get("type") not in ("sandbox_api", "email", "secure_link"):
            raise ValueError(f"Unsupported channel type '{ch.get('type')}'.")

    return schema_obj


def _resolve_path(root: dict[str, Any], dotted: str) -> Any:
    curr: Any = root
    for part in dotted.split("."):
        if not isinstance(curr, dict) or part not in curr:
            return None
        curr = curr[part]
    return curr


def scrub_payload_values(obj: Any) -> Any:
    """Recursively prevent Aadhaar, PAN, phone, or full bank account numbers inside ticket fields."""
    if isinstance(obj, dict):
        return {k: scrub_payload_values(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [scrub_payload_values(v) for v in obj]
    if not isinstance(obj, str):
        return obj
    cleaned = re.sub(r"\b\d{4}[\s-]\d{4}[\s-]\d{4}\b", "AADHAAR-REDACTED", obj)
    cleaned = re.sub(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", lambda m: f"PAN-XXXXX{m.group(0)[5:]}", cleaned)
    cleaned = re.sub(
        r"(?i)((?:account|acct|khate|khata|a/c)\s*(?:no\.?|number|#)?\s*[:#-]?\s*)(\d{9,18})\b",
        lambda m: f"{m.group(1)}ACCT-LAST4-{m.group(2)[-4:]}",
        cleaned,
    )
    cleaned = re.sub(
        r"(?:(?:\+?91|0)[\s-]?)?\b([6-9]\d{4}[\s-]?\d{5})\b",
        lambda m: "+91-XXXXXX" + re.sub(r"\D", "", m.group(1))[-4:],
        cleaned,
    )
    return cleaned


def filter_evidence_by_policy(
    evidence_items: list[dict[str, Any]],
    policy: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Strict default-deny: an item is allowed ONLY if in allow AND NOT in deny."""
    allow = set(policy.get("allow", []))
    deny = set(policy.get("deny", []))
    allowed: list[dict[str, Any]] = []
    withheld: list[dict[str, Any]] = []
    for item in evidence_items:
        cat = item.get("category", "")
        if cat in allow and cat not in deny:
            allowed.append(item)
        else:
            reason = (
                f"Explicitly denied by org policy ({cat})"
                if cat in deny
                else f"Not in org allow-list ({cat})"
            )
            withheld.append({**item, "withheld_reason": reason})
    return allowed, withheld


def compose_draft_payload(
    profile: dict[str, Any],
    canonical: dict[str, Any],
    injected_refs: dict[str, str] | None = None,
) -> dict[str, Any]:
    mapping = profile.get("field_mapping", {})
    root = {"canonical": canonical, "injected": injected_refs or {}}
    payload: dict[str, Any] = {}

    for target_field, spec in mapping.items():
        source = spec.get("source", "")
        if source.startswith("injected."):
            ref_key = source.split(".", 1)[1]
            if injected_refs and ref_key in injected_refs:
                payload[target_field] = injected_refs[ref_key]
            continue
        if source == "literal":
            if "default" in spec:
                payload[target_field] = spec["default"]
            continue
        val = _resolve_path(root, source)
        if val is None and "default" in spec:
            val = spec["default"]
        if val is not None:
            payload[target_field] = scrub_payload_values(val)

    return payload


def build_delegation_statement(authorizing_user: str, org_name: str, ticket_type: str) -> str:
    return (
        f"Authorized by {authorizing_user} via ResolveRail Consent Gate to submit "
        f"schema-validated packet ({ticket_type}) to {org_name} using approved evidence only. "
        "No user credentials or portal passwords are stored or used."
    )
