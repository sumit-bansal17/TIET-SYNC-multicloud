variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "us-central1"
}

variable "environment" {
  type    = string
  default = "production"
}

variable "image_uri" {
  description = "Artifact Registry container image URI for backend"
  type        = string
}

variable "database_url_secret_id" {
  type = string
}

variable "jwt_secret_id" {
  type = string
}

variable "cloud_sql_connection_name" {
  type = string
}

variable "gcs_bucket_name" {
  type = string
}

variable "client_url" {
  type    = string
  default = "http://localhost:3000"
}
