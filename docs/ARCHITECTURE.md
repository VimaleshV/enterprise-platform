# 1. Frontend & Backend Workflow Architecture

## 1.1 Big picture

```mermaid
flowchart LR
  U[User - browser] --> N[Nginx / Load balancer<br/>TLS, routing]
  N -->|/ | FE[Next.js frontend]
  N -->|/api| BE[Node.js API<br/>Express + TypeScript]
  BE --> MW[Middleware chain<br/>helmet · cors · JSON · auth · RBAC · validation]
  MW --> MODS[Business modules<br/>CRM · Recruitment · Finance · ERP · Users]
  MODS <--> BUS[(Event bus)]
  MODS --> DB[(MySQL 8)]
```

The platform is a **modular monolith**: one deployable backend, internally split into
independent modules with strict boundaries. This gives the simplicity of one codebase and
one database today, and a clean path to split a module into its own service later.

## 1.2 Flow of a user

1. User opens the app → Next.js serves the UI.
2. User logs in → `POST /api/auth/login` → backend checks bcrypt hash → returns
   **access token** (JWT, 15 min) + **refresh token** (JWT, 7 days) + user’s roles and permissions.
3. Frontend calls `GET /api/auth/me` on load and builds the **sidebar from permissions**:
   a Sales user sees *Dashboard, CRM, Finance*; an HR user sees *Dashboard, Recruitment, ERP*.
4. Every API call carries `Authorization: Bearer <access token>`.
5. On a 401 the frontend silently calls `/api/auth/refresh`, retries once, otherwise sends the user to `/login`.

> Hiding a menu item is only UX. **Security is enforced on the backend** on every route.

## 1.3 Flow of a request through the backend

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Express app
  participant Auth as authenticate
  participant R as requirePermission('crm:write')
  participant V as validate(zod)
  participant H as Route handler (CRM)
  participant D as MySQL
  participant E as Event bus
  B->>A: POST /api/crm/deals/:id/stage {stage:"won"}
  A->>Auth: verify JWT
  Auth-->>A: req.user (id, roles, permissions)
  A->>R: has crm:write ?
  R-->>A: yes (else 403)
  A->>V: body matches schema ?
  V-->>A: yes (else 400)
  A->>H: business rule: closed deals can't move
  H->>D: UPDATE crm_deals, INSERT audit_logs
  H->>E: emit crm.deal.won
  H-->>B: 200 updated deal
  E-->>E: Finance handler creates draft invoice
```

## 1.4 Flow of modules

| Module | Owns tables | Publishes events | Listens to |
|---|---|---|---|
| Users (platform) | users, roles, user_roles, audit_logs | – | – |
| CRM | crm_customers, crm_deals | `crm.deal.won` | – |
| Recruitment | rec_jobs, rec_candidates | `recruitment.candidate.hired` | – |
| Finance | fin_invoices | `finance.invoice.paid` | `crm.deal.won` |
| ERP | erp_employees, erp_products | – | `recruitment.candidate.hired` |

Rules that keep modules independent:
- A module **never imports another module’s code** and **never writes another module’s tables**.
- Cross-module links are stored as plain ids (e.g. `fin_invoices.customer_id`), with the
  needed data copied in the event (e.g. `customer_name`).
- Reactions happen through **events**, so CRM does not know Finance exists.

## 1.5 Business logic placement

- **Simple entities** (customers, jobs, products): generic `crudRoutes()` factory → list with
  search + pagination, get, create, update, delete, each permission-checked and audited.
- **Workflows** (deal stage, candidate pipeline, invoice status, stock movement): explicit
  routes with business rules – state machines, row locks, transactions.

## 1.6 Data flow example (end to end)

```mermaid
flowchart LR
  S[Sales marks deal WON] --> C[CRM updates deal]
  C -->|crm.deal.won| F[Finance creates DRAFT invoice]
  F --> FU[Finance user sends → paid]
  H[HR moves candidate to HIRED] -->|recruitment.candidate.hired| E[ERP creates employee]
```

## 1.7 Frontend architecture

```
frontend/
  lib/api.ts          single API client: token, refresh, error handling
  lib/modules.ts      menu registry (module → permission)
  app/login           public page
  app/(app)/layout    protected shell: checks session, permission-filtered sidebar
  app/(app)/<module>  one page per module
  components/Resource reusable list + search + create form + action buttons
```

Every module page is configuration of the shared `Resource` component, so a new module UI is
mostly a list of fields and columns.
