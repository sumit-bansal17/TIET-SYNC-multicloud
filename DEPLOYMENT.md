# TIET-Sync Production Deployment Guide (AWS & GCP)

This document provides complete instructions for deploying the **TIET-Sync** academic consultation and scheduling platform to **Amazon Web Services (AWS)** and **Google Cloud Platform (GCP)** with high availability, isolated private networking, automated migrations, multi-driver cloud object storage, and automated GitHub Actions CI/CD pipelines.

---

## Table of Contents
1. [Architecture Overviews](#1-architecture-overviews)
   - [AWS Production Architecture](#aws-production-architecture)
   - [GCP Production Architecture](#gcp-production-architecture)
2. [Environment Variables Reference](#2-environment-variables-reference)
3. [Local Production Testing (Docker Compose)](#3-local-production-testing-docker-compose)
4. [Deploying to AWS (ECS Fargate + RDS + CloudFront)](#4-deploying-to-aws)
5. [Deploying to GCP (Cloud Run + Cloud SQL + Firebase)](#5-deploying-to-gcp)
6. [CI/CD Pipelines (GitHub Actions)](#6-cicd-pipelines-github-actions)
7. [Cost Estimates & Sizing](#7-cost-estimates--sizing)
8. [Production Troubleshooting Runbook](#8-production-troubleshooting-runbook)

---

## 1. Architecture Overviews

### AWS Production Architecture

```mermaid
flowchart TD
    subgraph Client["Users & Browsers"]
        Browser["User Browser / Client"]
    end

    subgraph AWS["AWS Cloud (us-east-1)"]
        subgraph Edge["Global Edge Network"]
            CF["Amazon CloudFront CDN (HTTPS)"]
            S3Front["Amazon S3 Static Bucket\n(React Vite SPA)"]
        end

        subgraph VPC["VPC: 10.0.0.0/16"]
            subgraph PublicSubnets["Public Subnets (2 AZs)"]
                ALB["Application Load Balancer (ALB)\nListener :80/:443"]
                NAT["NAT Gateway (Outbound Internet)"]
            end

            subgraph PrivateApp["Private Application Subnets (2 AZs)"]
                ECS["ECS Fargate Tasks :5050\n(Node.js + Express API)\nHealth: /api/ready"]
            end

            subgraph IsolatedDB["Isolated Database Subnets (2 AZs)"]
                RDS["Amazon RDS PostgreSQL 16\n(Port 5432 - Private Only)"]
            end
        end

        subgraph CloudServices["Managed Cloud Services"]
            S3Uploads["Amazon S3 Private Bucket\n(Private Uploads / Workspace)"]
            Secrets["AWS Secrets Manager\n(DATABASE_URL, JWT_SECRET)"]
            Logs["Amazon CloudWatch Logs\n(/ecs/tiet-sync-production)"]
        end
    end

    Browser -->|HTTPS /*| CF
    CF -->|Static Assets| S3Front
    CF -->|/api/* & /uploads/*| ALB
    ALB -->|Port 5050 Forward| ECS
    ECS -->|SQL Port 5432| RDS
    ECS -->|Presigned URLs & Uploads| S3Uploads
    ECS -->|Fetch Secrets on Boot| Secrets
    ECS -->|Stream Logs| Logs
    ECS -->|Outbound Egress| NAT
```

### GCP Production Architecture

```mermaid
flowchart TD
    subgraph Client["Users & Browsers"]
        Browser["User Browser / Client"]
    end

    subgraph GCP["Google Cloud Platform (us-central1)"]
        subgraph Edge["Global Edge & CDN"]
            Hosting["Firebase Hosting / Cloud Storage\n(React Vite SPA + CDN)"]
        end

        subgraph Serverless["Serverless Compute"]
            CloudRun["Google Cloud Run v2 (Managed)\nBackend API :5050\nScaling: 0 to 10 instances\nHealth: /api/ready"]
        end

        subgraph Database["Managed Database"]
            CloudSQL["Cloud SQL for PostgreSQL 16\nPrivate UNIX Socket / Connector"]
        end

        subgraph ManagedServices["Google Managed Services"]
            GCS["Google Cloud Storage (GCS)\nUploads & Workspace Files"]
            SM["Google Secret Manager\n(DATABASE_URL, JWT_SECRET)"]
            Logging["Google Cloud Logging\n(Pino JSON Formatted)"]
        end
    end

    Browser -->|HTTPS /*| Hosting
    Hosting -->|Rewrite /api/**| CloudRun
    Browser -->|Direct API Calls| CloudRun
    CloudRun -->|Cloud SQL Auth Proxy| CloudSQL
    CloudRun -->|Signed URLs & GCS Client| GCS
    CloudRun -->|Secret Key Accessor| SM
    CloudRun -->|Structured Logs| Logging
```

---

## 2. Environment Variables Reference

| Variable Name | Required | Default | Allowed Values | Description |
| :--- | :---: | :---: | :---: | :--- |
| `NODE_ENV` | **Yes** | `development` | `development`, `production`, `test` | Runtime environment. In `production`, demo password shortcuts are disabled and secure cookies are enforced. |
| `PORT` | **Yes** | `5050` | Any valid port | HTTP port for Express API. Injected automatically by AWS ECS / GCP Cloud Run. |
| `DATABASE_URL` | **Yes** | — | Valid PostgreSQL or SQLite URL | Connection string for Prisma ORM. Production requires PostgreSQL. |
| `JWT_SECRET` | **Yes** | — | String (32+ chars) | Cryptographic key used to sign and verify JWT authentication tokens. |
| `CLIENT_URL` | **Yes** | `http://localhost:3000` | URL string | Allowed CORS origin for the frontend web application. |
| `STORAGE_DRIVER` | **Yes** | `local` | `local`, `s3`, `gcs` | Cloud-neutral file storage driver switch. Container production requires `s3` or `gcs`. |
| `STORAGE_BUCKET` | Conditional | — | S3/GCS bucket name | Required when `STORAGE_DRIVER` is set to `s3` or `gcs`. |
| `AWS_REGION` | Conditional | `us-east-1` | Valid AWS region | Required for AWS S3 and ECS logging. |
| `STORAGE_ENDPOINT`| Optional | — | URL string | Custom S3 endpoint for MinIO or LocalStack testing. |
| `LOG_LEVEL` | No | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` | Pino structured logger output verbosity level. |
| `MAX_USER_STORAGE_BYTES` | No | `20971520` | Positive integer (bytes) | Per-user workspace storage quota limit (default is 20 MB). |
| `MAX_UPLOAD_SIZE_BYTES` | No | `10485760` | Positive integer (bytes) | Maximum size allowed for a single file upload (default is 10 MB). |
| `ADMIN_EMAIL` | No | `admin@tietsync.internal` | Valid email | Email address for initial root administrator created during `npm run seed:prod`. |
| `ADMIN_PASSWORD` | No | `ChangeMeProd2026!` | Strong password | Master password for initial root administrator created during `npm run seed:prod`. |
| `VITE_API_URL` | **Yes (FE)** | `/api` | Relative or absolute URL | Injected during frontend Vite build time to point to backend API. |

---

## 3. Local Production Testing (Docker Compose)

You can run the entire production-like stack locally with **PostgreSQL 16**, automatic migrations, **Node.js 20** backend, and **Nginx SPA frontend** with a single command:

```bash
# 1. Start all services in the background
docker compose up --build -d

# 2. Inspect running services and health status
docker compose ps

# 3. View logs
docker compose logs -f backend

# 4. Run automated E2E tests against local Docker stack
npm test

# 5. Stop services
docker compose down -v
```

- Frontend: `http://localhost:3000`
- Backend API & Probes: `http://localhost:5050/api/ready`
- Root Admin Login: `admin@tietsync.internal` / `ChangeMeProd2026!`

---

## 4. Deploying to AWS

All infrastructure is defined as clean, modular Terraform files in `deploy/aws/`.

### Prerequisites
1. AWS CLI installed and configured (`aws configure`).
2. Terraform `>= 1.5.0` installed.
3. Docker installed and running.

### First-Time Setup
```bash
cd deploy/aws

# 1. Copy sample variables
cp terraform.tfvars.example terraform.tfvars

# 2. Edit terraform.tfvars:
# - Set a strong db_password
# - Set a random jwt_secret (generate via: openssl rand -base64 32)
# - Specify globally unique s3_uploads_bucket_name and s3_frontend_bucket_name

# 3. Initialize and validate Terraform configuration
terraform init
terraform validate

# 4. Plan and review changes (zero paid resources created during plan)
terraform plan -out=tfplan

# 5. Apply infrastructure
terraform apply tfplan

# 6. Run the automated deployment script to build, push, migrate, and deploy
./deploy.sh
```

### Ongoing Updates
Run the zero-downtime deployment script anytime code changes:
```bash
./deploy/aws/deploy.sh
```
This builds new images with git commit SHA tags, updates the ECS service with automatic rolling deployment, builds the frontend with Vite, syncs to S3, and creates an instant CloudFront cache invalidation.

---

## 5. Deploying to GCP

All infrastructure is defined as clean, modular Terraform files in `deploy/gcp/`.

### Prerequisites
1. Google Cloud SDK (`gcloud`) installed and logged in (`gcloud auth login`).
2. Active project set: `gcloud config set project YOUR_PROJECT_ID`.
3. Required APIs enabled:
   ```bash
   gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com storage.googleapis.com
   ```
4. Terraform `>= 1.5.0` installed.

### First-Time Setup
```bash
cd deploy/gcp

# 1. Copy sample variables
cp terraform.tfvars.example terraform.tfvars

# 2. Edit terraform.tfvars:
# - Set project_id
# - Set a strong db_password and jwt_secret
# - Specify globally unique GCS bucket names

# 3. Initialize and validate Terraform
terraform init
terraform validate

# 4. Plan and review changes
terraform plan -out=tfplan

# 5. Apply infrastructure
terraform apply tfplan

# 6. Run the automated deployment script
./deploy.sh
```

---

## 6. CI/CD Pipelines (GitHub Actions)

Continuous Integration and Continuous Deployment workflows are configured in `.github/workflows/`:

1. **`ci.yml`**:
   - Runs automatically on pull requests and pushes to `main`.
   - Steps: Typecheck (`tsc --noEmit`), unit/integration test suite (`npm test`), frontend & backend production builds, and Docker build test for both containers.

2. **`deploy-aws.yml`**:
   - Deploys on merge to `main` using **AWS IAM User Access Keys**.
   - Requires repository secrets: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_FRONTEND_S3_BUCKET` (or `S3_FRONTEND_BUCKET`), `AWS_CLOUDFRONT_DISTRIBUTION_ID` (or `CLOUDFRONT_DISTRIBUTION_ID`).

3. **`deploy-gcp.yml`**:
   - Deploys on merge to `main` using **GCP Workload Identity Federation**.
   - Requires repository secrets: `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GCP_PROJECT_ID`.

---

## 7. Cost Estimates & Sizing

### Low-Cost / Free-Tier Sizing (< \$20 / month)

| Cloud | Component | Resource Sizing | Estimated Cost |
| :--- | :--- | :--- | :--- |
| **AWS** | Compute | ECS Fargate 0.25 vCPU / 0.5 GB RAM (1 task) | ~\$10 / mo |
| **AWS** | Database | Amazon RDS PostgreSQL `db.t4g.micro` Single-AZ | AWS Free Tier eligible (750 hrs/mo for 12 mos), then ~\$15 / mo |
| **AWS** | CDN & Frontend | S3 Standard + CloudFront | < \$1 / mo (First 1 TB transfer free) |
| **AWS** | NAT Gateway | Single NAT Gateway (or use NAT instance for lower cost) | ~\$32 / mo (Omit NAT by placing ECS in public subnets for dev) |
| **GCP** | Compute | Cloud Run (Scale to zero when idle: min=0, max=10) | **\$0.00** (Within GCP Free Tier 2M requests/mo) |
| **GCP** | Database | Cloud SQL for PostgreSQL `db-f1-micro` | ~\$10 / mo |
| **GCP** | Storage | Google Cloud Storage (5 GB standard) | < \$0.20 / mo |
| **GCP** | Frontend | Firebase Hosting (Global CDN + SSL) | **\$0.00** (Free Tier) |

---

## 8. Production Troubleshooting Runbook

### 1. Database Connection Timeouts
- **Symptom**: `/api/ready` returns 503 `{"status":"unready","database":"disconnected"}`.
- **Cause**: Security Group / Firewall blocking port 5432 or incorrect connection string.
- **Remedy**:
  - In AWS: Verify RDS security group allows port 5432 ingress from the ECS task security group (`aws_security_group.ecs_tasks.id`).
  - In GCP: Ensure Cloud Run service has the Cloud SQL connection flag enabled and the service account has `roles/cloudsql.client`.

### 2. CORS Errors in Browser
- **Symptom**: Browser console logs `Access-Control-Allow-Origin blocked`.
- **Remedy**: Ensure `CLIENT_URL` environment variable on the backend matches the exact origin of the frontend (e.g. `https://d12345abcdef.cloudfront.net` or `https://tiet-sync.web.app`) without trailing slashes.

### 3. File Upload Quotas & File Rejection
- **Symptom**: File uploads return `400 Storage quota exceeded` or `400 Invalid file type`.
- **Remedy**:
  - The system enforces a strict 20 MB total workspace limit per user and a 10 MB limit per individual file. Delete unused files from the Workspace tab or increase `MAX_USER_STORAGE_BYTES` in environment configuration.
  - Allowed file types: `.pdf`, `.doc`, `.docx`, `.ppt`, `.pptx`, `.png`, `.jpg`, `.jpeg`. Executables (`.exe`) are blocked by security filters.

### 4. SPA 404 on Page Refresh
- **Symptom**: Accessing routes like `/admin/classrooms` or `/requests` directly returns 404.
- **Remedy**:
  - In AWS: Verify CloudFront custom error response rewrites 403 and 404 to `/index.html` with HTTP 200.
  - In Nginx: Ensure `try_files $uri $uri/ /index.html;` is present in `nginx.conf`.
  - In GCP / Firebase: Ensure `firebase.json` contains `"rewrites": [{"source": "**", "destination": "/index.html"}]`.
