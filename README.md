# ResolveRail

**Tell it once. We file it everywhere.** A privacy-first, cross-organization resolution middleware and forensic dispatch layer.

ResolveRail structures a multi-party dispute once, masks sensitive PII locally, routes across matching declarative JSON Org Profiles, generates separate schema-validated ticket payloads per recipient under strict default-deny disclosure policies, obtains explicit Consent Gate approval, dispatches in dependency waves (passing Wave 1 ticket reference IDs into Wave 2/3 tickets), and records every action in an append-only SHA-256 hash chain.

## One-Command Local Startup

```bash
./start.sh
```

This creates `.venv` (Python 3.11 via `uv`) if absent, installs backend and frontend dependencies if needed, and starts:
- **FastAPI Backend**: `http://127.0.0.1:8000`
- **React + Vite Frontend**: `http://127.0.0.1:5173`

Run the backend verification suite anytime:

```bash
.venv/bin/pytest -v
```

## Configuration

Copy `.env.example` to `.env` to customize:
- `USE_CACHED_AI=true` (default): Runs 100% offline using cached extraction outputs and deterministic multilingual regex parsers.
- `USE_CACHED_AI=false`: Sends only locally PII-masked text to Gemini (`GEMINI_API_KEY`) with deterministic fallback.
- `ENABLE_TAMPER_DEMO=true`: Enables the non-destructive SHA-256 tamper simulation control inside the Audit Ledger drawer.

## GitHub Pages Dual-Mode Build

When deployed as a static site (such as GitHub Pages via `.github/workflows/deploy-pages.yml`), the frontend runs with `VITE_STATIC_MODE=true`, switching automatically to the browser-local TypeScript engine (`ajv` JSON Schema validation, Web Crypto SHA-256 hash-chaining, `localStorage` persistence, and client-side `jsPDF` generation) so every scenario and sandbox console works without a live Python server.

## Files Created

- `protocol/profile_metaschema.json`: Strict meta-schema validating declarative Org Profiles.
- `protocol/orgs/`: Built-in FinTech (`payeasy.json`, `northfield_bank.json`, `cyber_intake.json`) and HealthTech (`city_care_hospital.json`, `medlink_tpa.json`, `shield_health_insurer.json`) Org Profiles.
- `protocol/schemas/`: JSON Schemas per ticket type.
- `protocol/external_packs/`: Hot-swappable non-fintech packs (`parcel_courier_pack.json`, `telecom_billing_pack.json`).
- `protocol/fixtures/`: Pre-seeded offline scenarios (`scenarios.json`, EN/MR/HI) and k-anonymized telemetry (`telemetry_seed.json`).
- `backend/config.py`, `backend/db.py`, `backend/ledger.py`, `backend/compiler.py`, `backend/router.py`, `backend/composer.py`, `backend/dispatcher.py`, `backend/pdf_pack.py`, `backend/telemetry.py`, `backend/main.py`: FastAPI engine, SQLite persistence, SHA-256 ledger, two-phase schema gate, SLA monitor, and PDF builder.
- `backend/adapters/`: `base.py`, `sandbox.py`, `email_smtp.py`, `secure_link.py`.
- `backend/tests/test_resolverail.py`: Automated verification suite covering PII non-collision, schema gating, selective disclosure, dependency injection, tamper detection, SLA escalation, hot-swap security, and `k < 5` telemetry suppression.
- `frontend/src/`: React + Vite + Tailwind v4 UI (`StartPage`, `PlanPage`, `DraftsConsentPage`, `TrackerPage`, `ResolvedPage`, `SandboxConsolePage`, `OutboundLogPage`, `SecureReceiverPage`, `OrgProfilesPage`, `TelemetryPage`, `LedgerDrawer`, `TopBar`, `staticEngine.ts`, `api.ts`).
- `start.sh`, `.env.example`, `.github/workflows/deploy-pages.yml`, `pyproject.toml`.
