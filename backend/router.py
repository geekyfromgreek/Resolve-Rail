import json
import sqlite3
from collections import deque
from typing import Any


def load_active_profiles(conn: sqlite3.Connection, pack_id: str | None = None) -> list[dict[str, Any]]:
    if pack_id:
        rows = conn.execute(
            "SELECT * FROM org_profiles WHERE active = 1 AND pack_id = ? ORDER BY slug ASC",
            (pack_id,),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM org_profiles WHERE active = 1 ORDER BY slug ASC"
        ).fetchall()

    profiles: list[dict[str, Any]] = []
    for r in rows:
        prof = json.loads(r["profile_json"])
        prof["_schema_obj"] = json.loads(r["schema_json"])
        prof["_is_builtin"] = bool(r["is_builtin"])
        profiles.append(prof)
    return profiles


def route_case(
    conn: sqlite3.Connection,
    canonical: dict[str, Any],
    preferred_pack_id: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Deterministically match active Org Profiles and compute dependency waves via Kahn's sort."""
    profiles = load_active_profiles(conn)
    identifiers = canonical.get("identifiers", {}) or {}
    issue_type = canonical.get("issue_type", "")

    matched: list[dict[str, Any]] = []
    for prof in profiles:
        trig = prof.get("triggers", {})
        req_issue_types = set(trig.get("issue_types", []))
        req_id_keys = trig.get("identifiers", [])

        if issue_type not in req_issue_types:
            continue

        matched_keys = [k for k in req_id_keys if identifiers.get(k) not in (None, "", [])]
        if not matched_keys and preferred_pack_id and prof.get("pack_id") == preferred_pack_id:
            matched_keys = ["pack_match"]
        if not matched_keys:
            continue

        reasons = [f"Issue type '{issue_type}' matches profile trigger"]
        if matched_keys != ["pack_match"]:
            reasons.append(f"Detected identifiers: {', '.join(matched_keys)}")
        matched.append({**prof, "_match_reasons": reasons})

    matched_by_slug = {p["slug"]: p for p in matched}

    # Build dependency graph restricted to matched orgs
    in_degree: dict[str, int] = {slug: 0 for slug in matched_by_slug}
    children: dict[str, list[str]] = {slug: [] for slug in matched_by_slug}
    waves: dict[str, int] = {slug: 1 for slug in matched_by_slug}

    for slug, prof in matched_by_slug.items():
        for dep in prof.get("depends_on", []):
            parent_slug = dep.get("org")
            if parent_slug in matched_by_slug:
                children[parent_slug].append(slug)
                in_degree[slug] += 1

    queue = deque([s for s, deg in in_degree.items() if deg == 0])
    ordered_slugs: list[str] = []
    while queue:
        curr = queue.popleft()
        ordered_slugs.append(curr)
        for nxt in children[curr]:
            waves[nxt] = max(waves[nxt], waves[curr] + 1)
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(ordered_slugs) != len(matched_by_slug):
        raise ValueError("Circular dependency detected in matched Org Profiles.")

    plan: list[dict[str, Any]] = []
    snapshot: dict[str, Any] = {}
    for slug in ordered_slugs:
        prof = matched_by_slug[slug]
        deps = [d for d in prof.get("depends_on", []) if d.get("org") in matched_by_slug]
        plan.append(
            {
                "org_slug": slug,
                "org_name": prof["name"],
                "domain": prof["domain"],
                "pack_id": prof["pack_id"],
                "ticket_type": prof["ticket_type"],
                "wave": waves[slug],
                "execution_mode": "parallel" if waves[slug] == 1 else "dependent",
                "depends_on": deps,
                "match_reasons": prof["_match_reasons"],
                "sla": prof["sla"],
                "channels": prof["channels"],
            }
        )
        snapshot_prof = {k: v for k, v in prof.items() if not k.startswith("_")}
        snapshot[slug] = {
            "profile": snapshot_prof,
            "schema": prof["_schema_obj"],
        }

    return plan, snapshot
