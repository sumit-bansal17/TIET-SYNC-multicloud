resource "google_storage_bucket" "uploads" {
  name                        = var.bucket_name
  location                    = var.region
  project                     = var.project_id
  force_destroy               = var.environment != "production"
  uniform_bucket_level_access = true

  versioning {
    enabled = true
  }

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD", "PUT", "POST"]
    response_header = ["*"]
    max_age_seconds = 3600
  }

  labels = {
    environment = var.environment
    project     = "tiet-sync"
  }
}
