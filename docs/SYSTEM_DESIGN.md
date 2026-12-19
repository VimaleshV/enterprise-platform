# 2. System Design

## 2.1 Requirements recap

| Requirement | How it is met |
|---|---|
| Multiple business domains in one app | Modular monolith, one folder per domain under `backend/src/modules` |
| Multiple users, role-based access | users ↔ roles (many-to-many), roles hold permission strings |
| Business data management | MySQL 8 (InnoDB), validated input (zod), transactions, audit log |
| Interactions between domains | Typed domain events (`crm.deal.won`, `recruitment.candidate.hired`) |
| New modules / users / features over time | Module contract + registry; roles & permissions are data |
| Scalable, maintainable, secure, production-ready | Stateless API, health checks, PM2, CI/CD, see sections below |

## 2.2 Application structure

```
backend/src
  config/env.ts        validated configuration (fails fast)
  core/                shared platform: db, logger, errors, events, audit, crud factory, module contract
  middleware/          authenticate, requirePermission, validate, error handler
  modules/
    auth/ users/ crm/ recruitment/ finance/ erp/
    index.ts           module registry
  db/migrations        versioned schema changes
  app.ts / server.ts   wiring + graceful shutdown
```

### Module contract
```ts
interface AppModule {
  name: string;              // also the permission prefix: crm:read, crm:write
  basePath: string;          // mounted under /api
  router: Router;
  registerEvents?: () => void;
}
```
**Adding a module (e.g. Projects):** create `modules/projects/index.ts`, add a migration for
`prj_*` tables, add one line to `modules/index.ts`, add `projects:*` to the roles that need it,
add one entry in the frontend `lib/modules.ts`. No existing module changes.

## 2.3 Role-based access control

- Permission format: `<module>:<action>` → `crm:read`, `crm:write`, `users:manage`.
- Wildcards: `crm:*` (whole module), `*` (admin).
- A user can have several roles; effective permissions = union.
- Permissions are put in the access token (short-lived, 15 min). On refresh they are
  reloaded from the DB, so a role change takes effect within 15 minutes.

| Role | Permissions |
|---|---|
| admin | `*` |
| sales | `crm:*`, `finance:read` |
| hr | `recruitment:*`, `erp:read` |
| finance | `finance:*`, `crm:read` |
| operations | `erp:*` |

Future: record-level rules (e.g. “sales sees only own deals”) via an `owner_id` filter, and
department/branch scoping.

## 2.4 Data model

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : grants
  users ||--o{ audit_logs : performs
  crm_customers ||--o{ crm_deals : has
  rec_jobs ||--o{ rec_candidates : receives
  crm_deals ||..o| fin_invoices : "deal_id (via event)"
  rec_candidates ||..o| erp_employees : "candidate_id (via event)"
```

- UUID primary keys (safe to expose, no guessing, easy to merge data).
- Table prefix = owning module.
- Dotted lines = links created by events, without foreign keys across modules, so a module
  can later move to its own database.
- Indexes on foreign keys, status/stage columns and search columns.
- Money as `NUMERIC(14,2)`, never float.

## 2.5 Module interactions (events)

The event bus is in-process today (`core/events.ts`), typed so a wrong payload fails at compile time.

Reliability decisions:
- Handlers are **idempotent**: unique `deal_id` / `candidate_id` + `ON CONFLICT DO NOTHING`, so a
  repeated event never creates duplicates.
- A failing handler is logged and never breaks the user’s request.

Next step for production scale (**transactional outbox**):
1. In the same DB transaction as the business change, insert the event into `outbox_events`.
2. A worker reads unsent rows and publishes to RabbitMQ / SQS / Redis Streams.
3. Consumers process and acknowledge; failed messages go to a dead-letter queue.
This guarantees no lost events even if the server crashes right after the commit.

## 2.6 Data integrity & consistency

- Workflow state machines (deal stage, candidate pipeline, invoice status) reject invalid moves.
- Stock changes use a transaction with `SELECT … FOR UPDATE` → no race conditions, no negative stock.
- User creation with roles runs in a single transaction.
- Every write is recorded in `audit_logs` (who, what, when, details).

## 2.7 Security

| Area | Measure |
|---|---|
| Passwords | bcrypt hash, never logged (pino redaction) |
| Tokens | short-lived JWT access + refresh, separate secrets (≥32 chars, validated at boot) |
| Brute force | rate limit on `/auth/login` |
| Authorization | permission check on every route, server-side |
| Input | zod validation, unknown fields stripped; parameterized SQL via Knex (no SQL injection) |
| Headers | helmet (HSTS, no-sniff, frame-guard…), CORS allow-list |
| Errors | no stack traces to clients; DB errors mapped to 400/409 |
| Audit | audit_logs for every write |
| Processes | run as an unprivileged user under PM2; only Nginx is public (firewall closes ports 3000/4000) |
| Secrets | env vars / secrets manager, never in git |

Production hardening backlog: refresh-token rotation + revocation list in Redis, httpOnly cookies
instead of localStorage, MFA for admins, field encryption for sensitive HR/finance data.

## 2.8 Scalability

```mermaid
flowchart LR
  LB[Load balancer] --> A1[API #1]
  LB --> A2[API #2]
  LB --> A3[API #n]
  A1 & A2 & A3 --> P[(MySQL primary)]
  P --> RR[(Read replica)]
  A1 & A2 & A3 --> RD[(Redis: cache, rate limits, sessions)]
  A1 & A2 & A3 --> MQ[(RabbitMQ / SQS)]
  MQ --> W[Workers: emails, reports, invoice PDFs]
```

- **Stateless API** (JWT) → scale horizontally behind a load balancer; auto-scale on CPU/latency.
- **Database**: connection pooling, indexes, pagination (max 100 rows), read replicas for
  reports, partitioning of `audit_logs` by month when it grows.
- **Caching**: Redis for roles/permissions lookups and dashboard aggregates.
- **Async work**: heavy jobs (PDFs, emails, imports) on a queue + workers, never in the request.
- **Splitting**: when one module (e.g. Finance) needs independent scaling or a separate team,
  move it to its own service + database; the event contract stays the same.
- **Multi-tenancy** (if sold to many companies): add `tenant_id` to every table, enforced
  by a shared query scope in the data layer (MySQL has no Row-Level Security), tenant id carried in the JWT.

## 2.9 Observability

- Structured JSON logs (pino) with request ids → CloudWatch / ELK / Loki.
- `/health` (liveness) and `/ready` (DB check) for load balancer probes.
- Metrics: request rate, error rate, p95 latency, DB pool usage (Prometheus/Grafana or CloudWatch).
- Alerts on 5xx spikes, high latency, failed event handlers.
