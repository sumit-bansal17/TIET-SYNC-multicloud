#!/usr/bin/env bash
# ==============================================================================
# TIET-Sync Automated AWS Deployment Script
# Deploys backend to ECS Fargate and frontend to S3 + CloudFront
# ==============================================================================
set -euo pipefail

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}=== TIET-Sync AWS Production Deployment ===${NC}"

# 1. Check prerequisites
for cmd in aws docker terraform; do
  if ! command -v "$cmd" &> /dev/null; then
    echo -e "${RED}Error: Required command '$cmd' is not installed or not in PATH.${NC}"
    exit 1
  fi
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

cd "${SCRIPT_DIR}"

# 2. Extract Terraform Outputs
echo -e "${YELLOW}[1/6] Reading infrastructure outputs from Terraform...${NC}"
AWS_REGION=$(terraform output -raw aws_region 2>/dev/null || echo "us-east-1")
ECS_CLUSTER=$(terraform output -raw ecs_cluster_name)
ECS_SERVICE=$(terraform output -raw ecs_service_name)
FRONTEND_BUCKET=$(terraform output -raw s3_frontend_bucket)
CLOUDFRONT_ID=$(terraform output -raw cloudfront_distribution_id)
FRONTEND_URL=$(terraform output -raw frontend_url)

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REPO="tiet-sync-backend"
ECR_URI="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%s)

echo -e "  AWS Region:        ${AWS_REGION}"
echo -e "  ECS Cluster:       ${ECS_CLUSTER}"
echo -e "  Frontend URL:      ${FRONTEND_URL}"
echo -e "  Image Tag:         ${IMAGE_TAG}"

# 3. Authenticate Docker with Amazon ECR
echo -e "${YELLOW}[2/6] Authenticating Docker with Amazon ECR...${NC}"
# Ensure ECR repository exists
aws ecr describe-repositories --repository-names "${ECR_REPO}" --region "${AWS_REGION}" >/dev/null 2>&1 || \
  aws ecr create-repository --repository-name "${ECR_REPO}" --region "${AWS_REGION}" >/dev/null

aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

# 4. Build and Push Backend Docker Image
echo -e "${YELLOW}[3/6] Building and pushing Backend container image...${NC}"
cd "${ROOT_DIR}"
docker build -t "${ECR_URI}:${IMAGE_TAG}" -t "${ECR_URI}:latest" -f backend/Dockerfile .
docker push "${ECR_URI}:${IMAGE_TAG}"
docker push "${ECR_URI}:latest"

# 5. Update ECS Service
echo -e "${YELLOW}[4/6] Updating ECS Fargate service with new container image...${NC}"
aws ecs update-service \
  --cluster "${ECS_CLUSTER}" \
  --service "${ECS_SERVICE}" \
  --force-new-deployment \
  --region "${AWS_REGION}" >/dev/null

echo -e "  Waiting for ECS service deployment to stabilize..."
aws ecs wait services-stable \
  --cluster "${ECS_CLUSTER}" \
  --services "${ECS_SERVICE}" \
  --region "${AWS_REGION}"

# 6. Build and Deploy Frontend to S3 & CloudFront
echo -e "${YELLOW}[5/6] Building React frontend bundle with Vite...${NC}"
cd "${ROOT_DIR}"
VITE_API_URL="/api" npm run build:frontend

echo -e "${YELLOW}[6/6] Syncing frontend static bundle to S3 and invalidating CloudFront...${NC}"
aws s3 sync dist "s3://${FRONTEND_BUCKET}" --delete --cache-control "public, max-age=31536000, immutable" --exclude "index.html"
aws s3 cp dist/index.html "s3://${FRONTEND_BUCKET}/index.html" --cache-control "no-cache, no-store, must-revalidate"

aws cloudfront create-invalidation \
  --distribution-id "${CLOUDFRONT_ID}" \
  --paths "/*" >/dev/null

echo -e "${GREEN}======================================================${NC}"
echo -e "${GREEN}🎉 AWS DEPLOYMENT COMPLETED SUCCESSFULLY! 🎉${NC}"
echo -e "${GREEN}Application URL: ${FRONTEND_URL}${NC}"
echo -e "${GREEN}Health Check:    ${FRONTEND_URL}/api/health${NC}"
echo -e "${GREEN}======================================================${NC}"
