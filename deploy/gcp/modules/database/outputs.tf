output "instance_connection_name" {
  description = "Cloud SQL instance connection name (PROJECT_ID:REGION:INSTANCE_NAME)"
  value       = google_sql_database_instance.postgres.connection_name
}

output "public_ip_address" {
  value = google_sql_database_instance.postgres.public_ip_address
}

output "database_url" {
  description = "Database URL for Prisma over Cloud SQL Auth Proxy / Unix Socket"
  value       = "postgresql://${var.db_user}:${var.db_password}@localhost:5432/${var.db_name}?host=/cloudsql/${google_sql_database_instance.postgres.connection_name}"
  sensitive   = true
}
