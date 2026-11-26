terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.50"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "TIET-Sync"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

# 1. Network: VPC, Subnets, Gateways
module "network" {
  source      = "./modules/network"
  environment = var.environment
}

# 2. S3 Storage: Private Uploads Bucket
module "storage" {
  source          = "./modules/storage"
  environment     = var.environment
  bucket_name     = var.s3_uploads_bucket_name
  allowed_origins = ["https://${module.cdn.cloudfront_domain_name}", "http://localhost:3000"]
}

# 3. Secrets Manager: DATABASE_URL & JWT_SECRET
module "secrets" {
  source       = "./modules/secrets"
  environment  = var.environment
  database_url = module.database.database_url
  jwt_secret   = var.jwt_secret
}

# 4. Database: RDS PostgreSQL 16
module "database" {
  source                = "./modules/database"
  environment           = var.environment
  vpc_id                = module.network.vpc_id
  db_subnet_group_name  = module.network.db_subnet_group_name
  ecs_security_group_id = module.ecs.ecs_security_group_id
  db_password           = var.db_password
}

# 5. ECS Fargate & ALB
module "ecs" {
  source             = "./modules/ecs"
  environment        = var.environment
  aws_region         = var.aws_region
  vpc_id             = module.network.vpc_id
  public_subnet_ids  = module.network.public_subnet_ids
  private_subnet_ids = module.network.private_subnet_ids
  container_image    = var.container_image
  secrets_arn        = module.secrets.secret_arn
  s3_bucket_arn      = module.storage.bucket_arn
  s3_bucket_name     = module.storage.bucket_name
  client_url         = "https://${module.cdn.cloudfront_domain_name}"
}

# 6. CDN: S3 Static Website & CloudFront
module "cdn" {
  source       = "./modules/cdn"
  environment  = var.environment
  bucket_name  = var.s3_frontend_bucket_name
  alb_dns_name = module.ecs.alb_dns_name
}
