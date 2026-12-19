#!/usr/bin/env bash
# Git-based deploy, run ON THE SERVER from the repo checkout:
#   ./scripts/deploy.sh            # deploy latest origin/main
#   ./scripts/deploy.sh <sha|tag>  # deploy a specific commit (also how you roll back)
# Needs: git, Node 22, MySQL reachable via backend/.env, PM2 (npm i -g pm2), Nginx (nginx/nginx.conf).
set -euo pipefail

REF="${1:-origin/main}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Refusing to deploy: the server checkout has local changes." >&2
  exit 1
fi

echo "==> Fetching and checking out $REF"
git fetch --prune --tags origin
git checkout --detach "$REF"
echo "    now at $(git rev-parse --short HEAD)"

echo "==> Backend: install, build, migrate"
cd "$ROOT/backend"
npm ci
npm run build
npm run db:migrate:prod     # migrations are backward-compatible, so they run before the reload

echo "==> Frontend: install, build"
cd "$ROOT/frontend"
npm ci
# Empty = same origin: the browser calls /api through Nginx. NEXT_PUBLIC_* is baked in at build time.
NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-}" npm run build

echo "==> Reloading processes"
cd "$ROOT"
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

echo "==> Waiting for /ready"
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:4000/ready >/dev/null; then
    echo "Deployed $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 2
done
echo "Backend did not become ready; roll back with: ./scripts/deploy.sh <previous-sha>" >&2
exit 1
