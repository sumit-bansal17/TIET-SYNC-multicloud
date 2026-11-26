variable "aws_region" {
  description = "AWS region for all provisioned resources"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "production"
}

variable "db_password" {
  description = "Master password for PostgreSQL RDS instance"
  type        = string
  sensitive   = true
}

variable "jwt_secret" {
  description = "Secret key for signing JWT tokens"
  type        = string
  sensitive   = true
}

variable "container_image" {
  description = "ECR image URI for backend container"
  type        = string
  default     = "123456789012.dkr.ecr.us-east-1.amazonaws.com/tiet-sync-backend:latest"
}

variable "s3_uploads_bucket_name" {
  description = "Name for the private uploads S3 bucket"
  type        = string
  default     = "tiet-sync-prod-uploads-us-east-1"
}

variable "s3_frontend_bucket_name" {
  description = "Name for the frontend static hosting S3 bucket"
  type        = string
  default     = "tiet-sync-prod-frontend-us-east-1"
}
