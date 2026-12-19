# Step-by-Step: Build This Project Manually

Follow the steps in order. Each step says **what to create**, **why**, and **how to check it works**.
The finished code for every file is in this repo, so if you get stuck, compare with it.

Tools needed: Node.js 22+, Git, VS Code, MySQL 8 (or XAMPP MariaDB 10.4+), Postman or curl.

---

## Phase 0 — Plan (30 min, write this before coding)

1. List the modules: CRM, Recruitment, Finance, ERP + platform (Users/Auth).
2. List roles and what they can do (see table in `SYSTEM_DESIGN.md §2.3`).
3. Decide the cross-module workflows:
   - Deal **won** in CRM → draft **invoice** in Finance
   - Candidate **hired** in Recruitment → **employee** in ERP
4. Choose architecture: **modular monolith** (explain why in the interview: simple to run,
   strict module boundaries, can be split into services later).

---

## Phase 1 — Project setup

### Step 1. Create folders
```bash
mkdir enterprise-platform && cd enterprise-platform
git init
mkdir backend frontend docs nginx
```

### Step 2. Create the MySQL database
```bash
mysql -uroot -p -e "CREATE DATABASE enterprise CHARACTER SET utf8mb4; CREATE USER 'app'@'localhost' IDENTIFIED BY 'app'; GRANT ALL ON enterprise.* TO 'app'@'localhost';"
```
(With XAMPP, start MySQL in the XAMPP Control Panel first; `mysql` is in `C:\xampp\mysql\bin`.)
Check: `mysql -uapp -papp enterprise -e "select 1"` works.

### Step 3. Backend packages
```bash
cd backend
npm init -y
npm i express knex mysql2 zod jsonwebtoken bcryptjs helmet cors pino pino-http express-rate-limit dotenv
npm i -D typescript tsx vitest supertest @types/express @types/jsonwebtoken @types/cors @types/node @types/supertest
```
Then:
- In `package.json` add `"type": "module"` and copy the `scripts` block from this repo.
- Create `tsconfig.json` (copy from repo).
- Create `.env` from `.env.example`.

**Why each package:** express = HTTP server · knex + mysql2 = SQL query builder + driver ·
zod = input validation · jsonwebtoken = JWT · bcryptjs = password hashing · helmet = security
headers · pino = fast JSON logs · express-rate-limit = brute-force protection · tsx = run TS directly.

---

## Phase 2 — Backend core (the platform every module uses)

Create these files in this order (`backend/src/...`):

| # | File | What it does |
|---|---|---|
| 4 | `config/env.ts` | Reads `.env`, validates with zod, app stops if a secret is missing |
| 5 | `core/db.ts` | One Knex connection pool |
| 6 | `core/logger.ts` | pino logger, hides passwords/tokens |
| 7 | `core/errors.ts` | `AppError` class + `NotFound`, `Forbidden`, `BadRequest` helpers |
| 8 | `middleware/error.ts` | Turns any error into a clean JSON response (no stack traces) |
| 9 | `middleware/validate.ts` | `validate(schema)` → 400 with field errors |
| 10 | `middleware/auth.ts` | `authenticate` (verify JWT) + `requirePermission('crm:write')` |
| 11 | `core/events.ts` | Typed event bus (`emit` / `on`) |
| 12 | `core/audit.ts` | `audit(userId, action, entity, id)` writes to `audit_logs` |
| 13 | `core/module.ts` | The `AppModule` interface every module implements |
| 14 | `core/crud.ts` | `crudRoutes()` – list/search/paginate/get/create/update/delete with permissions + audit |

Tip: understand `requirePermission` well — interviewers will ask how RBAC works.
`crm:*` matches `crm:read` and `crm:write`; `*` matches everything.

---

## Phase 3 — Database

### Step 15. Migration
Create `src/db/migrations/20261219000001_init.ts` with all tables (copy from repo).
Notice: tables are prefixed by module (`crm_`, `rec_`, `fin_`, `erp_`), money is `decimal`,
ids are UUID, `fin_invoices.deal_id` and `erp_employees.candidate_id` are **unique** (this
makes event handling safe to repeat).

### Step 16. Migration runner — `src/db/migrate.ts`
```bash
npm run db:migrate
```
Check: `Batch 1: 20261219000001_init`. Open the DB (DBeaver/pgAdmin) and see the tables.

### Step 17. Seed — `src/db/seed.ts`
```bash
npm run db:seed
```
Creates 5 roles and 5 users (password `Password@123`).

---

## Phase 4 — Modules

### Step 18. Auth (`modules/auth/`)
- `auth.service.ts`: `login` (bcrypt compare → tokens), `refresh`, `loadAuthUser` (roles → permissions).
- `index.ts`: routes `/login` (rate-limited), `/refresh`, `/me`.

### Step 19. Users (`modules/users/index.ts`)
Admin-only (`users:manage`): list users, list roles, create user with roles (transaction),
change roles, view audit logs.

### Step 20. CRM (`modules/crm/index.ts`)
- `crudRoutes` for `/customers` and `/deals`.
- Workflow route `POST /deals/:id/stage` → when stage becomes `won`, **emit `crm.deal.won`**.

### Step 21. Recruitment (`modules/recruitment/index.ts`)
- `crudRoutes` for `/jobs` and `/candidates`.
- State machine `applied → interview → offer → hired` (or `rejected`).
- On `hired` → **emit `recruitment.candidate.hired`**.

### Step 22. Finance (`modules/finance/index.ts`)
- Invoices list, summary, create, status change (`draft → sent → paid`).
- `registerEvents()`: **listen to `crm.deal.won`** → insert draft invoice (`onConflict('deal_id').ignore()`).

### Step 23. ERP (`modules/erp/index.ts`)
- `crudRoutes` for `/employees` and `/products`.
- `POST /products/:id/stock` uses a **transaction + `forUpdate()` row lock**; stock can’t go negative.
- `registerEvents()`: **listen to `recruitment.candidate.hired`** → create employee.

### Step 24. Registry + app
- `modules/index.ts`: array of all modules.
- `app.ts`: helmet, cors, json, logger, `/health`, `/ready`, `/api/auth`, then loop over modules:
  mount router under `/api` behind `authenticate`, call `registerEvents()`.
- `server.ts`: start server + graceful shutdown on SIGTERM.

### Step 25. Run it
```bash
npm run dev
```
Check with curl/Postman:
```bash
curl -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" ^
  -d "{\"email\":\"sales@demo.com\",\"password\":\"Password@123\"}"
```
Copy `accessToken`, then:
```bash
curl http://localhost:4000/api/crm/customers -H "Authorization: Bearer <token>"   # 200
```
Log in as `hr@demo.com` and call the same URL → **403**. That proves RBAC works.

### Step 26. Test the cross-module flow manually
1. As sales: create customer → create deal → `POST /api/crm/deals/<id>/stage {"stage":"won"}`
2. As finance: `GET /api/finance/invoices` → a draft invoice appeared automatically.
3. As hr: create job → candidate → move `interview`, `offer`, `hired`
4. As ops: `GET /api/erp/employees` → the candidate is now an employee.

### Step 27. Automated tests — `tests/platform.test.ts`
```bash
npm test
```
8 tests: wrong password, no token, 403 for wrong role, read-only role, validation, deal→invoice,
candidate→employee + blocked transitions, stock can’t go negative.

---

## Phase 5 — Frontend (Next.js)

### Step 28. Create the app
```bash
cd ../frontend
npm init -y
npm i next react react-dom
npm i -D typescript @types/react @types/react-dom @types/node
```
Copy `package.json` scripts, `tsconfig.json`, `next.config.ts`. Create `.env.local`:
```
NEXT_PUBLIC_API_URL=http://localhost:4000
```

### Step 29. Files in order

| # | File | What it does |
|---|---|---|
| 29a | `lib/api.ts` | fetch wrapper: adds token, refreshes on 401, `can(user, perm)` helper |
| 29b | `lib/modules.ts` | menu items with required permission |
| 29c | `app/globals.css`, `app/layout.tsx`, `app/page.tsx` | styles, root layout, redirect to dashboard |
| 29d | `app/login/page.tsx` | login form → saves tokens |
| 29e | `components/AuthContext.tsx` | shares logged-in user |
| 29f | `app/(app)/layout.tsx` | protected shell: calls `/auth/me`, sidebar filtered by permission |
| 29g | `components/Resource.tsx` | reusable table + search + create form + action buttons |
| 29h | `app/(app)/dashboard/page.tsx` | counts per module the user can see |
| 29i | `crm`, `recruitment`, `finance`, `erp`, `admin` pages | each one configures `Resource` |

### Step 30. Run
```bash
npm run dev     # http://localhost:3000
```
Check: log in as each demo user — the sidebar changes per role. Win a deal as sales, then
log in as finance and see the invoice. Hire a candidate as hr, then see the employee in ERP.

---

## Phase 6 — Production packaging

### Step 31. PM2 process file
- `ecosystem.config.cjs`: backend `dist/server.js` (2 instances, cluster mode) + frontend `next start`.
- PM2 restarts crashed processes and reloads without downtime.

### Step 32. Nginx + deploy script
- `nginx/nginx.conf`: `/api` → 127.0.0.1:4000, `/` → 127.0.0.1:3000.
- `scripts/deploy.sh [ref]`: git fetch + checkout → `npm ci` + build → migrate → `pm2 startOrReload` → wait for `/ready`.
```bash
./scripts/deploy.sh          # on the server, from the repo checkout
node backend/dist/db/seed.js # demo data once (not for production)
```
Open http://<server>.

### Step 33. CI
`.github/workflows/ci.yml`: on every push → install, typecheck, migrate, seed, test, build;
on `main` → SSH to the server and run `scripts/deploy.sh <sha>`.

---

## Phase 7 — Documentation (what the assignment asks for)

| Expectation in the task | File |
|---|---|
| Frontend & Backend Workflow Architecture | `docs/ARCHITECTURE.md` |
| System Design | `docs/SYSTEM_DESIGN.md` |
| Deployment Plan | `docs/DEPLOYMENT.md` |

Push to GitHub — the Mermaid diagrams render automatically there.

---

## How to explain it in the interview (2-minute pitch)

1. “It’s a **modular monolith**: one deployable, but each domain is an isolated module with its
   own tables and routes, registered through a common `AppModule` contract.”
2. “**RBAC** is permission-based (`module:action`, wildcards), roles are data, checked on every
   route; the UI only hides what the API already blocks.”
3. “Modules **talk through domain events**, never direct calls. Handlers are idempotent.
   In production I’d add a transactional outbox + RabbitMQ.”
4. “Business rules live in explicit workflow routes: state machines, transactions, row locks.”
5. “Security: bcrypt, short JWT + refresh, rate limiting, helmet, zod validation, audit log.”
6. “Scale: stateless API behind a load balancer, MySQL with read replicas, Redis cache, queues
   for heavy work, and any module can be extracted into a service later.”

## Ideas if you have extra time
- Add `outbox_events` table + worker (you already know RabbitMQ/Celery patterns).
- Swagger/OpenAPI docs (`swagger-ui-express`).
- Record-level access: sales sees only own deals (`created_by = req.user.id`).
- Multi-tenancy with `tenant_id` on every table, enforced in a shared query scope (MySQL has no Row-Level Security).
