#!/bin/sh
# Starts everything: database, API, worker and web in Docker; the model server and
# trainer on this machine, so they can use its GPU. Ctrl+C stops the last two.
set -e
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Install Docker (on macOS: brew install colima docker docker-compose)"; exit 1; }
docker info >/dev/null 2>&1 || colima start
[ -f .env ] || printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
grep -q '^SEED_PASSWORD=.' .env || printf 'SEED_PASSWORD=%s\n' "$(openssl rand -hex 12)" >> .env
PY=ml/.venv/bin/python
if [ ! -x "$PY" ]; then
  python3 -m venv ml/.venv
  ml/.venv/bin/pip install -q -r ml/requirements.txt -r ml/requirements-model.txt
fi
[ -d backend/node_modules ] || (cd backend && npm ci)
[ -f backend/.env ] || sed "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" backend/.env.example > backend/.env
mkdir -p data/models data/public data/training
[ -f data/models/shared-v2/adapter/adapter_model.safetensors ] ||
  echo "No trained model in data/models/shared-v2 (see TRAINING.md for the download)."
CODE_VERSION=$(git rev-parse --short HEAD 2>/dev/null || echo unknown) docker compose up -d --build --wait
trap 'kill 0' INT TERM EXIT
(cd ml && exec .venv/bin/python -m kc_ml.serve) &
(cd backend && exec npm run trainer) &
echo "Open http://localhost:${WEB_PORT:-3000}"
echo "Sign in as priya@northwind.example. The first password is SEED_PASSWORD in .env"
wait
