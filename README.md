node --version
v26.15.0

cd backend
.env
npm install
npm run db:migrate
npm run db:seed   # Password@123
npm run dev    # http://localhost:4000
npm test  

cd frontend
.env
npm install
npm run dev            # http://localhost:3000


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