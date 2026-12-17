import json
import sqlite3
from typing import Any

from .config import FIXTURES_DIR


def get_dpdp_telemetry(conn: sqlite3.Connection) -> dict[str, Any]:
    seed_path = FIXTURES_DIR / "telemetry_seed.json"
    seed_data = json.loads(seed_path.read_text(encoding="utf-8"))
    k_threshold = int(seed_data.get("k_threshold", 5))

    live_rows = conn.execute(
        """
        SELECT org_slug, COUNT(*) AS cnt, SUM(sla_breached) AS breaches
        FROM dispatched_tickets
        GROUP BY org_slug
        """
    ).fetchall()
    live_map = {r["org_slug"]: {"cnt": int(r["cnt"]), "breaches": int(r["breaches"] or 0)} for r in live_rows}

    domain_mapping = {
        "fintech_upi": "fintech_upi_app",
        "fintech_banking": "fintech_remitter_bank",
        "cyber_forensics": "cyber_forensic_intake",
        "healthtech_tpa": "healthtech_tpa_insurer",
        "ecommerce_support": "ecommerce_logistics",
    }

    buckets_by_id = {b["bucket_id"]: dict(b) for b in seed_data.get("seeded_buckets", [])}
    org_rows = conn.execute("SELECT slug, name, domain FROM org_profiles").fetchall()
    for org in org_rows:
        live = live_map.get(org["slug"])
        if not live:
            continue
        bucket_id = domain_mapping.get(org["domain"], f"ext_{org['domain']}")
        if bucket_id in buckets_by_id:
            buckets_by_id[bucket_id]["case_count"] += live["cnt"]
        else:
            buckets_by_id[bucket_id] = {
                "bucket_id": bucket_id,
                "org_category": org["name"],
                "domain": org["domain"],
                "region_cluster": "External Active Pack",
                "case_count": live["cnt"],
                "avg_first_response_hours": 8.0,
                "avg_resolution_hours": 24.0,
                "sla_breach_rate_pct": round((live["breaches"] / max(live["cnt"], 1)) * 100, 1),
                "top_friction_driver": "Live session telemetry bucket",
            }

    rendered_buckets: list[dict[str, Any]] = []
    for b in buckets_by_id.values():
        count = int(b["case_count"])
        suppressed = count < k_threshold
        if suppressed:
            rendered_buckets.append(
                {
                    "bucket_id": b["bucket_id"],
                    "org_category": b["org_category"],
                    "domain": b["domain"],
                    "region_cluster": b["region_cluster"],
                    "case_count": count,
                    "suppressed": True,
                    "suppression_note": f"Insufficient volume (k < {k_threshold}); granular metrics withheld under DPDP k-anonymity.",
                    "avg_first_response_hours": None,
                    "avg_resolution_hours": None,
                    "sla_breach_rate_pct": None,
                    "top_friction_driver": "Suppressed",
                }
            )
        else:
            rendered_buckets.append({**b, "suppressed": False, "suppression_note": None})

    return {
        "privacy_guarantee": seed_data.get("privacy_guarantee"),
        "k_threshold": k_threshold,
        "pii_exposed": False,
        "buckets": rendered_buckets,
    }
