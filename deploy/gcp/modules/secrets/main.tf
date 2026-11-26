# Secret 1: DATABASE_URL
resource "google_secret_manager_secret" "database_url" {
  secret_id = "tiet-sync-${var.environment}-database-url"
  project   = var.project_id

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    project     = "tiet-sync"
  }
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = var.database_url
}

# Secret 2: JWT_SECRET
resource "google_secret_manager_secret" "jwt_secret" {
  secret_id = "tiet-sync-${var.environment}-jwt-secret"
  project   = var.project_id

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    project     = "tiet-sync"
  }
}

resource "google_secret_manager_secret_version" "jwt_secret" {
  secret      = google_secret_manager_secret.jwt_secret.id
  secret_data = var.jwt_secret
}
