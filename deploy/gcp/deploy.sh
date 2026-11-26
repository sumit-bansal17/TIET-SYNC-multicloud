#!/usr/bin/env bash
# ==============================================================================
# TIET-Sync Automated GCP Deployment Script
# Deploys backend to Google Cloud Run and frontend to Firebase Hosting / Cloud Storage
# ==============================================================================
set -euo pipefail

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}=== TIET-Sync GCP Production Deployment ===${NC}"

# Check prerequisites
for cmd in gcloud docker terraform; do
  if ! command -v "$cmd" &> /dev/null; then
    echo -e "${RED}Error: Required command '$cmd' is not installed or not in PATH.${NC}"
    exit 1
  fi
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

cd "${SCRIPT_DIR}"

# 1. Read Terraform Outputs
echo -e "${YELLOW}[1/5] Reading GCP infrastructure settings from Terraform...${NC}"
PROJECT_ID=$(gcloud config get-value project 2>/dev/null || echo "")
if [ -z "${PROJECT_ID}" ]; then
  echo -e "${RED}Error: No GCP active project set in gcloud config.${NC}"
  exit 1
fi

REGION="us-central1"
SERVICE_NAME="tiet-sync-production-api"
REPO_NAME="tiet-sync"
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%s)
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/backend:${IMAGE_TAG}"

echo -e "  GCP Project:       ${PROJECT_ID}"
echo -e "  Region:            ${REGION}"
echo -e "  Image URI:         ${IMAGE_URI}"

# 2. Configure Docker authentication for Artifact Registry
echo -e "${YELLOW}[2/5] Authenticating Docker with Artifact Registry...${NC}"
# Ensure Artifact Registry repository exists
gcloud artifacts repositories describe "${REPO_NAME}" --location="${REGION}" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "${REPO_NAME}" --repository-format=docker --location="${REGION}" >/dev/null

gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet

# 3. Build and Push Backend Docker Image
echo -e "${YELLOW}[3/5] Building and pushing Backend container to Artifact Registry...${NC}"
cd "${ROOT_DIR}"
docker build -t "${IMAGE_URI}" -t "${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/backend:latest" -f backend/Dockerfile .
docker push "${IMAGE_URI}"
docker push "${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/backend:latest"

# 4. Deploy to Cloud Run
echo -e "${YELLOW}[4/5] Deploying updated image to Cloud Run...${NC}"
gcloud run deploy "${SERVICE_NAME}" \
  --image="${IMAGE_URI}" \
  --region="${REGION}" \
  --platform="managed" \
  --allow-unauthenticated \
  --quiet

CLOUD_RUN_URL=$(gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --format="value(status.url)")

# 5. Build and Deploy Frontend
echo -e "${YELLOW}[5/5] Building and deploying frontend SPA...${NC}"
cd "${ROOT_DIR}"
VITE_API_URL="${CLOUD_RUN_URL}/api" npm run build:frontend

if command -v firebase &> /dev/null; then
  echo "Deploying frontend to Firebase Hosting..."
  firebase deploy --only hosting
else
  echo -e "${YELLOW}Note: 'firebase' CLI not found. Static bundle is built in dist/ for Firebase/GCS deployment.${NC}"
fi

echo -e "${GREEN}======================================================${NC}"
echo -e "${GREEN}🎉 GCP DEPLOYMENT COMPLETED SUCCESSFULLY! 🎉${NC}"
echo -e "${GREEN}Backend Cloud Run URL: ${CLOUD_RUN_URL}${NC}"
echo -e "${GREEN}Health Check:          ${CLOUD_RUN_URL}/api/health${NC}"
echo -e "${GREEN}======================================================${NC}"
