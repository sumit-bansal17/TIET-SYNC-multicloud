output "endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "address" {
  value = aws_db_instance.postgres.address
}

output "port" {
  value = aws_db_instance.postgres.port
}

output "database_url" {
  description = "Complete PostgreSQL connection string for Prisma"
  value       = "postgresql://${var.db_user}:${var.db_password}@${aws_db_instance.postgres.endpoint}/${var.db_name}?schema=public"
  sensitive   = true
}

output "security_group_id" {
  value = aws_security_group.rds.id
}
