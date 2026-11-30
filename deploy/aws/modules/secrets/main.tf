resource "aws_secretsmanager_secret" "app_secrets" {
  name                    = "tiet-sync/${var.environment}/app-secrets"
  recovery_window_in_days = 0 # Immediate deletion on destroy for clean teardown

  tags = {
    Name        = "tiet-sync-${var.environment}-secrets"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

resource "aws_secretsmanager_secret_version" "app_secrets" {
  secret_id = aws_secretsmanager_secret.app_secrets.id
  secret_string = jsonencode({
    DATABASE_URL   = var.database_url
    JWT_SECRET     = var.jwt_secret
    ADMIN_EMAIL    = var.admin_email
    ADMIN_PASSWORD = var.admin_password
  })
}
