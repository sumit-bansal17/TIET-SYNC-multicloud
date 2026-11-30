terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.50"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "tiet-sync"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

# Generate unique bucket suffix and secure secrets if not supplied
resource "random_id" "bucket_suffix" {
  byte_length = 4
}

resource "random_password" "db_password" {
  length           = 20
  special          = false
}

resource "random_password" "jwt_secret" {
  length  = 64
  special = false
}

resource "random_password" "admin_password" {
  length           = 16
  special          = true
  override_special = "!@#%^&*-_"
}

locals {
  resolved_db_password     = var.db_password != "" ? var.db_password : random_password.db_password.result
  resolved_jwt_secret      = var.jwt_secret != "" ? var.jwt_secret : random_password.jwt_secret.result
  resolved_admin_password  = var.admin_password != "" ? var.admin_password : random_password.admin_password.result
  resolved_uploads_bucket  = var.s3_uploads_bucket_name != "" ? var.s3_uploads_bucket_name : "tiet-sync-${var.environment}-uploads-${random_id.bucket_suffix.hex}"
  resolved_frontend_bucket = var.s3_frontend_bucket_name != "" ? var.s3_frontend_bucket_name : "tiet-sync-${var.environment}-frontend-${random_id.bucket_suffix.hex}"
}

# 1. Network: VPC, Subnets, Security Groups & ALB
module "network" {
  source             = "./modules/network"
  environment        = var.environment
  enable_nat_gateway = var.enable_nat_gateway
}

# 2. CDN: S3 Static Website & CloudFront (Routes /api/* to ALB)
module "cdn" {
  source       = "./modules/cdn"
  environment  = var.environment
  bucket_name  = local.resolved_frontend_bucket
  alb_dns_name = module.network.alb_dns_name
}

# 3. S3 Storage: Private Uploads Bucket
module "storage" {
  source          = "./modules/storage"
  environment     = var.environment
  bucket_name     = local.resolved_uploads_bucket
  allowed_origins = ["https://${module.cdn.cloudfront_domain_name}"]
}

# 4. Database: RDS PostgreSQL 16 (Single-AZ, Private Isolated Subnets)
module "database" {
  source                = "./modules/database"
  environment           = var.environment
  vpc_id                = module.network.vpc_id
  db_subnet_group_name  = module.network.db_subnet_group_name
  ecs_security_group_id = module.network.ecs_security_group_id
  db_password           = local.resolved_db_password
}

# 5. Secrets Manager: DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
module "secrets" {
  source         = "./modules/secrets"
  environment    = var.environment
  database_url   = module.database.database_url
  jwt_secret     = local.resolved_jwt_secret
  admin_email    = var.admin_email
  admin_password = local.resolved_admin_password
}

# 6. ECR & ECS Fargate Backend Service
module "ecs" {
  source                = "./modules/ecs"
  environment           = var.environment
  aws_region            = var.aws_region
  subnet_ids            = var.enable_nat_gateway ? module.network.private_subnet_ids : module.network.public_subnet_ids
  assign_public_ip      = !var.enable_nat_gateway
  ecs_security_group_id = module.network.ecs_security_group_id
  target_group_arn      = module.network.target_group_arn
  container_image       = var.container_image
  secrets_arn           = module.secrets.secret_arn
  s3_bucket_arn         = module.storage.bucket_arn
  s3_bucket_name        = module.storage.bucket_name
  client_url            = "https://${module.cdn.cloudfront_domain_name}"
  desired_count         = var.desired_count
}
