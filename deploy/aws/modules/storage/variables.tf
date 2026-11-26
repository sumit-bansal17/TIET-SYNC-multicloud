variable "environment" {
  type    = string
  default = "production"
}

variable "bucket_name" {
  description = "Globally unique name for the uploads S3 bucket"
  type        = string
}

variable "allowed_origins" {
  description = "Origins allowed for CORS (e.g. CloudFront URL, custom domain)"
  type        = list(string)
  default     = ["*"]
}
