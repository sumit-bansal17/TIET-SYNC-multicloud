output "aws_region" {
  value = var.aws_region
}

output "frontend_url" {
  description = "Global CloudFront HTTPS endpoint for the React frontend & /api/* proxy"
  value       = "https://${module.cdn.cloudfront_domain_name}"
}

output "api_endpoint" {
  description = "Application Load Balancer direct HTTP endpoint for backend API"
  value       = "http://${module.network.alb_dns_name}"
}

output "cloudfront_distribution_id" {
  value = module.cdn.cloudfront_distribution_id
}

output "s3_frontend_bucket" {
  value = module.cdn.bucket_id
}

output "s3_uploads_bucket" {
  value = module.storage.bucket_name
}

output "rds_endpoint" {
  value = module.database.endpoint
}

output "ecr_repository_url" {
  value = module.ecs.ecr_repository_url
}

output "ecr_repository_name" {
  value = module.ecs.ecr_repository_name
}

output "ecs_cluster_name" {
  value = module.ecs.ecs_cluster_name
}

output "ecs_service_name" {
  value = module.ecs.ecs_service_name
}

output "ecs_task_definition_family" {
  value = module.ecs.task_definition_family
}

output "ecs_subnet_ids" {
  value = var.enable_nat_gateway ? module.network.private_subnet_ids : module.network.public_subnet_ids
}

output "ecs_security_group_id" {
  value = module.network.ecs_security_group_id
}

output "secrets_manager_secret_name" {
  value = module.secrets.secret_name
}

output "log_group_name" {
  value = module.ecs.log_group_name
}
