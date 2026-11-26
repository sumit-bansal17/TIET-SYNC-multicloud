output "cloud_run_url" {
  description = "Public HTTPS URL for backend Cloud Run service"
  value       = module.compute.service_url
}

output "frontend_url" {
  description = "Public URL for static frontend assets"
  value       = module.frontend.website_url
}

output "cloud_sql_connection_name" {
  value = module.database.instance_connection_name
}

output "uploads_bucket_name" {
  value = module.storage.bucket_name
}
