variable "environment" {
  type    = string
  default = "production"
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "container_image" {
  description = "ECR image URI for backend container"
  type        = string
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
