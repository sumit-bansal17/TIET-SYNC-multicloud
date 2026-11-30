#!/usr/bin/env bash
# ==============================================================================
# TIET-Sync Automated AWS Deployment Script
# Deploys backend to ECS Fargate, runs migrations/seed, and updates S3 + CloudFront
# ==============================================================================
set -euo pipefail

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}=== TIET-Sync AWS Production Deployment ===${NC}"

for cmd in aws docker terraform; do
  if ! command -v "$cmd" &> /dev/null; then
    echo -e "${RED}Error: Required command '$cmd' is not installed or not in PATH.${NC}"
    exit 1
  fi
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

cd "${SCRIPT_DIR}"

echo -e "${YELLOW}[1/7] Reading infrastructure outputs from Terraform...${NC}"
AWS_REGION=$(terraform output -raw aws_region)
ECS_CLUSTER=$(terraform output -raw ecs_cluster_name)
ECS_SERVICE=$(terraform output -raw ecs_service_name)
TASK_FAMILY=$(terraform output -raw ecs_task_definition_family)
ECR_URI=$(terraform output -raw ecr_repository_url)
ECR_REPO=$(terraform output -raw ecr_repository_name)
SUBNET_IDS=$(terraform output -json ecs_subnet_ids | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).join(','))")
ECS_SG=$(terraform output -raw ecs_security_group_id)
FRONTEND_BUCKET=$(terraform output -raw s3_frontend_bucket)
CLOUDFRONT_ID=$(terraform output -raw cloudfront_distribution_id)
FRONTEND_URL=$(terraform output -raw frontend_url)

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%s)

echo -e "  AWS Region:        ${AWS_REGION}"
echo -e "  ECS Cluster:       ${ECS_CLUSTER}"
echo -e "  Frontend URL:      ${FRONTEND_URL}"
echo -e "  Image Tag:         ${IMAGE_TAG}"

echo -e "${YELLOW}[2/7] Authenticating Docker with Amazon ECR...${NC}"
aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

echo -e "${YELLOW}[3/7] Building (linux/amd64) and pushing Backend container image...${NC}"
cd "${ROOT_DIR}"
docker build --platform linux/amd64 -t "${ECR_URI}:${IMAGE_TAG}" -t "${ECR_URI}:latest" -f backend/Dockerfile .
docker push "${ECR_URI}:${IMAGE_TAG}"
docker push "${ECR_URI}:latest"

echo -e "${YELLOW}[4/7] Running production database migrations & seed via one-off ECS task...${NC}"
TASK_ARN=$(aws ecs run-task \
  --cluster "${ECS_CLUSTER}" \
  --task-definition "${TASK_FAMILY}" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[${SUBNET_IDS}],securityGroups=[${ECS_SG}],assignPublicIp=ENABLED}" \
  --overrides '{"containerOverrides":[{"name":"backend","command":["sh","-c","npx prisma migrate deploy && npx tsx prisma/seed.prod.ts"]}]}' \
  --region "${AWS_REGION}" \
  --query 'tasks[0].taskArn' --output text)

echo -e "  Waiting for migration task ${TASK_ARN}..."
aws ecs wait tasks-stopped --cluster "${ECS_CLUSTER}" --tasks "${TASK_ARN}" --region "${AWS_REGION}"
EXIT_CODE=$(aws ecs describe-tasks --cluster "${ECS_CLUSTER}" --tasks "${TASK_ARN}" --region "${AWS_REGION}" --query 'tasks[0].containers[0].exitCode' --output text)
if [ "${EXIT_CODE}" != "0" ]; then
  echo -e "${RED}Error: Migration task failed with exit code ${EXIT_CODE}. Check CloudWatch Logs.${NC}"
  exit 1
fi
echo -e "  Migrations and production seed completed cleanly."

echo -e "${YELLOW}[5/7] Updating ECS Fargate service with new container image...${NC}"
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

echo -e "${YELLOW}[6/7] Building React frontend bundle with Vite...${NC}"
cd "${ROOT_DIR}"
VITE_API_URL="/api" npm run build:frontend

echo -e "${YELLOW}[7/7] Syncing frontend static bundle to S3 and invalidating CloudFront...${NC}"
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
