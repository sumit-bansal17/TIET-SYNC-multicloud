output "frontend_url" {
  description = "Global CloudFront HTTPS endpoint for the React frontend application"
  value       = "https://${module.cdn.cloudfront_domain_name}"
}

output "api_endpoint" {
  description = "Application Load Balancer direct HTTP endpoint for backend API"
  value       = "http://${module.ecs.alb_dns_name}"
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

output "ecs_cluster_name" {
  value = module.ecs.ecs_cluster_name
}

output "ecs_service_name" {
  value = module.ecs.ecs_service_name
}
