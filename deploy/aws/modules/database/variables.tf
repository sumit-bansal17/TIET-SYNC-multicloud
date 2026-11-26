variable "environment" {
  type    = string
  default = "production"
}

variable "vpc_id" {
  type = string
}

variable "db_subnet_group_name" {
  type = string
}

variable "ecs_security_group_id" {
  description = "Security group of the ECS tasks allowed to connect to PostgreSQL"
  type        = string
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

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "allocated_storage" {
  type    = number
  default = 20
}
