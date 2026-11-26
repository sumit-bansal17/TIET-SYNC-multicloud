output "service_url" {
  description = "Public HTTPS endpoint for the Cloud Run service"
  value       = google_cloud_run_v2_service.backend.uri
}

output "service_name" {
  value = google_cloud_run_v2_service.backend.name
}

output "service_account_email" {
  value = google_service_account.cloud_run.email
}
