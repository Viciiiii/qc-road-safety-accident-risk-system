#!/usr/bin/env bash
# Runs the whole app in production mode on Linux or macOS: the API also serves the built
# frontend, so everything is on one address (http://localhost:8000 by default).
# On a Linux server, run it as a service instead (deploy/qc-road-safety.service), which
# also restarts it if it stops.
#   HOST  127.0.0.1 (default) = only this computer; 0.0.0.0 = other computers too
#   PORT  8000 (default)
set -euo pipefail
cd "$(dirname "$0")/../backend"
[ -x venv/bin/python ] || { echo "No venv in backend. Set up the backend first (see README)."; exit 1; }
[ -f .env ] || { echo "No backend/.env. Copy .env.example to .env and fill in the database password first."; exit 1; }
[ -f ../frontend/dist/index.html ] || { echo "The frontend isn't built yet: cd frontend && npm ci && npm run build"; exit 1; }
exec venv/bin/python -m uvicorn app.main:app --host "${HOST:-127.0.0.1}" --port "${PORT:-8000}" --workers 1
