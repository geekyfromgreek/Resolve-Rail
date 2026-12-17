#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -d ".venv" ]; then
  uv venv --python 3.11 .venv
  uv pip install --python .venv/bin/python fastapi uvicorn pydantic jsonschema fpdf2 python-multipart pytest httpx
fi

if [ ! -d "frontend/node_modules" ]; then
  (cd frontend && npm install)
fi

cleanup() {
  echo ""
  echo "Stopping ResolveRail services..."
  kill "${BACK_PID:-}" "${FRONT_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting ResolveRail Backend on http://127.0.0.1:8000 ..."
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
BACK_PID=$!

echo "Starting ResolveRail Frontend on http://127.0.0.1:5173 ..."
(cd frontend && npm run dev) &
FRONT_PID=$!

wait
