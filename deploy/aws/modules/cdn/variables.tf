variable "environment" {
  type    = string
  default = "production"
}

variable "bucket_name" {
  description = "S3 bucket name for frontend static hosting"
  type        = string
}

variable "alb_dns_name" {
  description = "ALB DNS name for proxying /api/* requests directly through CloudFront (optional unified domain)"
  type        = string
}
