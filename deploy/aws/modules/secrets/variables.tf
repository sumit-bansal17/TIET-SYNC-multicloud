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

variable "admin_email" {
  type    = string
  default = "admin@tiet-sync.edu"
}

variable "admin_password" {
  type      = string
  sensitive = true
}
