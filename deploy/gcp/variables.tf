variable "project_id" {
  description = "Google Cloud Project ID"
  type        = string
}

variable "region" {
  description = "Google Cloud Region"
  type        = string
  default     = "us-central1"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "production"
}

variable "db_password" {
  description = "Cloud SQL master user password"
  type        = string
  sensitive   = true
}

variable "jwt_secret" {
  description = "JWT Signing secret"
  type        = string
  sensitive   = true
}

variable "image_uri" {
  description = "Artifact Registry container image URI for backend"
  type        = string
  default     = "us-central1-docker.pkg.dev/my-project/tiet-sync/backend:latest"
}

variable "gcs_uploads_bucket_name" {
  description = "GCS bucket name for file uploads"
  type        = string
  default     = "tiet-sync-prod-uploads"
}

variable "gcs_frontend_bucket_name" {
  description = "GCS bucket name for frontend static hosting"
  type        = string
  default     = "tiet-sync-prod-frontend"
}
