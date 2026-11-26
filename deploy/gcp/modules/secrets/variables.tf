variable "project_id" {
  type = string
}

variable "environment" {
  type    = string
  default = "production"
}

variable "database_url" {
  type      = string
  sensitive = true
}

variable "jwt_secret" {
  type      = string
  sensitive = true
}
