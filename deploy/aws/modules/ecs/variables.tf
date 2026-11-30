variable "environment" {
  type    = string
  default = "production"
}

variable "subnet_ids" {
  type = list(string)
}

variable "assign_public_ip" {
  type    = bool
  default = true
}

variable "ecs_security_group_id" {
  type = string
}

variable "target_group_arn" {
  type = string
}

variable "container_image" {
  description = "Optional override ECR image URI for backend container"
  type        = string
  default     = ""
}

variable "app_port" {
  type    = number
  default = 5050
}

variable "cpu" {
  type    = number
  default = 256
}

variable "memory" {
  type    = number
  default = 512
}

variable "desired_count" {
  type    = number
  default = 1
}

variable "secrets_arn" {
  type = string
}

variable "s3_bucket_arn" {
  type = string
}

variable "s3_bucket_name" {
  type = string
}

variable "client_url" {
  type = string
}

variable "aws_region" {
  type = string
}
