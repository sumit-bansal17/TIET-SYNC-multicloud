# TIET-Sync AWS Deployment Log

Tracks every AWS resource created (name, ID, console link) and every command executed during deployment.

---

## Step 0: Inspection & Preparation (Local, $0 Cost)

### Project Audit Findings
- **Database**:
  - Local dev: SQLite (`prisma/schema.prisma`, `prisma/dev.db`)
  - Production / Containers: PostgreSQL 16 (`prisma/schema.postgresql.prisma`, initial migration generated at `prisma/migrations/0001_init/migration.sql`)
- **File Uploads**:
  - Abstracted via `server/src/services/storage.service.ts` (`STORAGE_DRIVER=local|s3|gcs`).
  - Production AWS uses `S3StorageDriver` (`@aws-sdk/client-s3` + presigned URLs via IAM ECS Task Role). Max 10 MB/file, 20 MB user quota.
- **Auth Tokens**:
  - Dual support in `server/src/middleware/auth.ts`: `Authorization: Bearer <jwt>` header (from `localStorage`) AND `HttpOnly` cookie (`tiet_sync_token`, `secure: true`, `sameSite: 'none'` in production).
  - CloudFront serves both frontend (`/`) and backend (`/api/*`) on the same HTTPS origin to prevent CORS/third-party cookie issues.
- **Hardcoded `localhost` / Ports**:
  - Dev-only fallbacks remain for local dev (`http://localhost:3000`, port `5050` default); production overrides via `CLIENT_URL`, `PORT`, `VITE_API_URL=/api`.
- **Docker / Compose / Terraform**:
  - `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `.dockerignore`, and `deploy/aws/` Terraform modules prepared and updated for low cost (no NAT Gateway by default, `db.t4g.micro`, Fargate `0.25 vCPU / 0.5 GB`, `Project=tiet-sync` tags).

### Commands Run & Verified
- `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.postgresql.prisma --script > prisma/migrations/0001_init/migration.sql`
- `/opt/homebrew/bin/brew tap hashicorp/tap && /opt/homebrew/bin/brew install awscli hashicorp/tap/terraform docker docker-compose colima` (`aws-cli/2.42.4`, `Docker 29.10.1`, `Terraform v1.17.2`)
- `cd deploy/aws && terraform init -backend=false && terraform validate` → `Success! The configuration is valid.`
- `docker build -t tiet-sync-backend:test -f backend/Dockerfile .` → Built cleanly
- `docker build -t tiet-sync-frontend:test -f frontend/Dockerfile .` → Built cleanly
- `docker compose up --build -d` (PostgreSQL 16 + `prisma migrate deploy` + `seed.prod.ts` + Nginx proxy) → Verified `/api/ready` (`200 OK`) and `POST /api/auth/login` (`200 OK` admin JWT), then `docker compose down -v`.

---

## Step 1: AWS Account, Budget, MFA & CLI Setup
- Checked signed-in AWS Console (`eu-north-1` & IAM `us-east-1`, Account ID `070215089577`).
- Verified Root user MFA is **enabled** and Root user has no active access keys.
- Verified existing IAM users: `github-ci` exists; no `tiet-sync` deployer user configured locally yet.
- Verified AWS Budgets: no budget alerts configured yet.
- Awaiting user region choice, $10/month budget alert email/creation, and local `aws configure` CLI setup.

---

## Step 2: AWS Infrastructure Provisioning (Terraform)
*(Pending cost approval & Step 1 completion)*

---

## Step 3: Build, Push & Release
*(Pending Step 2)*

---

## Step 4: Live Verification
*(Pending Step 3)*
