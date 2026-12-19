# Modular Enterprise Platform

One application for **CRM, Recruitment, Finance and ERP**, with role-based access and
event-driven interactions between business domains.

**Stack:** Node.js 22 · TypeScript · Express 5 · MySQL 8.4 · Knex · Zod · JWT ·
Next.js 16 (React 19) · PM2 · Nginx · GitHub Actions

## Documents (assignment deliverables)
1. [Frontend & Backend Workflow Architecture](docs/ARCHITECTURE.md)
2. [System Design](docs/SYSTEM_DESIGN.md)
3. [Deployment Plan](docs/DEPLOYMENT.md)
4. [Step-by-step build guide](docs/STEP_BY_STEP.md)

## Features
- Modular monolith: each domain is an isolated module (`backend/src/modules/*`) behind a common contract
- RBAC with `module:action` permissions and wildcards; menus and actions follow permissions
- Cross-module workflows through typed domain events:
  - CRM deal **won** → Finance **draft invoice**
  - Recruitment candidate **hired** → ERP **employee**
- Workflow state machines, transactional stock control with row locks, audit log for every write
- Security: bcrypt, access + refresh JWT, login rate limit, helmet, CORS allow-list, input validation
- Health/readiness probes, structured logs, graceful shutdown, CI pipeline with git-based deploy
- Integration tests for auth, RBAC and cross-module flows

## Run locally
```bash
# 1. Database: any local MySQL 8 or XAMPP MariaDB 10.4+
mysql -uroot -p -e "CREATE DATABASE enterprise CHARACTER SET utf8mb4; CREATE USER 'app'@'localhost' IDENTIFIED BY 'app'; GRANT ALL ON enterprise.* TO 'app'@'localhost';"
# (or skip the user and point DATABASE_URL in backend/.env at mysql://root@127.0.0.1:3306/enterprise)

# 2. Backend
cd backend
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed
npm run dev            # http://localhost:4000
npm test               # in another terminal

# 3. Frontend
cd ../frontend
cp .env.example .env.local
npm install
npm run dev            # http://localhost:3000
```

## Deploy (git + PM2)
On the server (Node 22, MySQL, Nginx, `npm i -g pm2`): clone the repo, create `backend/.env`,
install `nginx/nginx.conf`, then:
```bash
./scripts/deploy.sh            # latest origin/main: build, migrate, pm2 reload, wait for /ready
./scripts/deploy.sh <sha>      # a specific commit, also used to roll back
```
CI runs the same script over SSH on every push to `main` (see [Deployment Plan](docs/DEPLOYMENT.md)).

## Demo users (password `Password@123`)
| Email | Role | Sees |
|---|---|---|
| admin@demo.com | admin | everything + Users & Roles |
| sales@demo.com | sales | CRM (edit), Finance (view) |
| hr@demo.com | hr | Recruitment (edit), ERP (view) |
| finance@demo.com | finance | Finance (edit), CRM (view) |
| ops@demo.com | operations | ERP (edit) |

## API overview
| Method | Path | Permission |
|---|---|---|
| POST | /api/auth/login, /api/auth/refresh | public |
| GET | /api/auth/me | logged in |
| GET/POST/PATCH/DELETE | /api/crm/customers, /api/crm/deals | crm:read / crm:write |
| POST | /api/crm/deals/:id/stage | crm:write |
| GET/POST/PATCH/DELETE | /api/recruitment/jobs, /api/recruitment/candidates | recruitment:* |
| POST | /api/recruitment/candidates/:id/stage | recruitment:write |
| GET/POST | /api/finance/invoices, GET /api/finance/summary | finance:read / write |
| POST | /api/finance/invoices/:id/status | finance:write |
| GET/POST/PATCH/DELETE | /api/erp/employees, /api/erp/products | erp:* |
| POST | /api/erp/products/:id/stock | erp:write |
| GET/POST/PATCH | /api/users, /api/users/roles, /api/users/:id/roles, /api/users/audit-logs | users:manage |
| GET | /health, /ready | public |

List endpoints support `?q=search&page=1&limit=20`.
