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

variable "tier" {
  type    = string
  default = "db-f1-micro"
}

variable "db_name" {
  type    = string
  default = "tiet_sync"
}

variable "db_user" {
  type    = string
  default = "tiet_sync_user"
}

variable "db_password" {
  type      = string
  sensitive = true
}
