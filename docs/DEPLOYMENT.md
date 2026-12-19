# 3. Deployment Plan

## 3.1 Environments

| Environment | Purpose | Data | Deployed when |
|---|---|---|---|
| Local | development | seed data, local MySQL / XAMPP | developer machine |
| Dev / QA | integration testing | fake data | every merge to `develop` |
| Staging | production copy, UAT | anonymised copy | release branch / tag |
| Production | real users | real data | manual approval after staging |

Each environment has its own database, secrets and URL. The same git commit (SHA) moves from
staging to production: every server checks out that exact commit and builds it with `npm ci`
(locked dependencies), so what was tested is what ships.

## 3.2 Infrastructure (AWS example)

```mermaid
flowchart TB
  U[Users] --> R53[Route 53 DNS] --> CF[CloudFront CDN]
  CF --> ALB[Application Load Balancer + ACM TLS + WAF]
  subgraph VPC
    subgraph Public subnets
      ALB
    end
    subgraph Private subnets
      APP[EC2 Auto Scaling group x2+<br/>Nginx + PM2: backend cluster + Next.js]
      W[EC2: workers under PM2]
      RDS[(RDS for MySQL Multi-AZ + read replica)]
      EC[(ElastiCache Redis)]
      MQ[(Amazon MQ RabbitMQ / SQS)]
    end
  end
  ALB --> APP
  APP --> RDS & EC & MQ
  W --> MQ & RDS
  APP --> S3[(S3: documents, resumes, invoice PDFs)]
  APP --> CW[CloudWatch logs/metrics/alarms]
  SM[Secrets Manager] -.-> APP
```

| Service | Why |
|---|---|
| EC2 Auto Scaling + PM2 | plain Node processes, PM2 cluster mode and zero-downtime reloads; the group replaces unhealthy servers |
| ALB | TLS termination, health checks on `/ready`, spreads traffic across servers |
| RDS for MySQL Multi-AZ | managed backups, failover, point-in-time recovery |
| ElastiCache Redis | cache, rate limiting across instances, token revocation |
| SQS / RabbitMQ | domain events and background jobs |
| S3 | file storage (resumes, invoices) |
| Secrets Manager | DB password, JWT secrets |
| CloudWatch | logs, metrics, alarms |
| WAF | block common attacks (SQLi, bots) |

Smaller budget option: one VM (EC2 / DigitalOcean) with Nginx + Let’s Encrypt + PM2 and a
managed MySQL. Same deploy script, same config.

## 3.3 CI/CD pipeline

```mermaid
flowchart LR
  PR[Pull request] --> CI[CI: install, typecheck, migrate, test, build]
  CI --> M[Merge to main]
  M --> STG[SSH to staging: deploy.sh SHA<br/>git checkout, npm ci, build, migrate, pm2 reload]
  STG --> SM[Smoke tests]
  SM --> AP{Manual approval}
  AP --> PROD[deploy.sh SHA on each production server, one at a time]
```

Implemented in `.github/workflows/ci.yml`: test + build on every push, then a `deploy` job on `main`
that SSHes to the server and runs `scripts/deploy.sh <sha>`. It needs the repository variables
`DEPLOY_HOST`, `DEPLOY_USER` and `DEPLOY_PATH` and the secret `DEPLOY_SSH_KEY`, and is skipped until
`DEPLOY_HOST` is set. Required reviewers on the `production` environment give the manual approval gate.

## 3.4 Deployment approach

1. **Migrations first**: `deploy.sh` runs `npm run db:migrate:prod` before reloading the processes.
   Migrations are written backward-compatible (add column → deploy → backfill → remove old
   column in a later release) so old and new versions can run together.
2. **Zero-downtime reload**: `pm2 startOrReload` restarts the backend cluster one worker at a time
   (the app shuts down gracefully on SIGINT/SIGTERM); with several servers, deploy one at a time and
   let the ALB health check on `/ready` take each back into rotation.
3. **Rollback**: `./scripts/deploy.sh <previous-sha>` (or re-run an older CI deploy); DB changes are
   additive so rollback is safe.
4. **Config**: 12-factor, everything from env vars; secrets from Secrets Manager written to `backend/.env` on the server (never committed).

## 3.5 Backups & disaster recovery

- RDS automated daily snapshots + point-in-time recovery (7–35 days).
- Multi-AZ automatic failover.
- Target: RPO ≤ 5 minutes, RTO ≤ 1 hour. Restore drill every quarter.

## 3.6 Monitoring & alerts

- Dashboards: request rate, 5xx rate, p95 latency, CPU/memory, DB connections, queue depth.
- Alerts (Slack/email/PagerDuty): 5xx > 1% for 5 min, p95 > 1s, DB CPU > 80%, failed jobs.

## 3.7 Production checklist

- [ ] Strong unique JWT secrets per environment
- [ ] HTTPS only, HSTS
- [ ] CORS limited to the real frontend domain
- [ ] DB not publicly accessible (private subnet)
- [ ] Demo seed users NOT created in production; create first admin manually
- [ ] Log retention and audit log retention policy
- [ ] At least 2 servers behind the load balancer (no single point of failure)
- [ ] Firewall: only 80/443 (and SSH from known IPs) open; 3000/4000 stay internal
- [ ] `pm2 startup` run once so processes come back after a reboot

## 3.8 Set up a single server

```bash
# once, as the deploy user (Node 22, git, MySQL client and Nginx installed)
npm i -g pm2
git clone <repo-url> /srv/enterprise-platform && cd /srv/enterprise-platform
cp backend/.env.example backend/.env       # set DATABASE_URL, strong JWT secrets, CORS_ORIGIN
sudo cp nginx/nginx.conf /etc/nginx/nginx.conf && sudo nginx -s reload
./scripts/deploy.sh                        # build, migrate, start under PM2
node backend/dist/db/seed.js               # demo data (not for production)
pm2 startup                                # follow the printed command so PM2 survives reboots
# open http://<server>
```
