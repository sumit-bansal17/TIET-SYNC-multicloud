variable "aws_region" {
  description = "AWS region for all provisioned resources"
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "production"
}

variable "enable_nat_gateway" {
  description = "Set true for NAT Gateway (~$32/mo); false uses strict-SG public subnets for ECS to minimize cost"
  type        = bool
  default     = false
}

variable "desired_count" {
  description = "Number of ECS backend tasks (set 0 before pushing first image, then 1)"
  type        = number
  default     = 1
}

variable "db_password" {
  description = "Optional custom DB password; auto-generated via random_password if empty"
  type        = string
  default     = ""
  sensitive   = true
}

variable "jwt_secret" {
  description = "Optional custom 64-char JWT secret; auto-generated if empty"
  type        = string
  default     = ""
  sensitive   = true
}

variable "admin_email" {
  description = "Email for the initial production Admin user"
  type        = string
  default     = "admin@tiet-sync.edu"
}

variable "admin_password" {
  description = "Optional custom initial Admin password; auto-generated if empty"
  type        = string
  default     = ""
  sensitive   = true
}

variable "container_image" {
  description = "Optional ECR image URI override; defaults to the Terraform-managed ECR repository"
  type        = string
  default     = ""
}

variable "s3_uploads_bucket_name" {
  description = "Optional globally unique uploads S3 bucket name"
  type        = string
  default     = ""
}

variable "s3_frontend_bucket_name" {
  description = "Optional globally unique frontend S3 bucket name"
  type        = string
  default     = ""
}
