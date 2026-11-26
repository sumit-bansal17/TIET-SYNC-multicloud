# Cloud Storage bucket for static SPA assets
resource "google_storage_bucket" "frontend" {
  name                        = var.bucket_name
  location                    = var.region
  project                     = var.project_id
  force_destroy               = var.environment != "production"
  uniform_bucket_level_access = true

  website {
    main_page_suffix = "index.html"
    not_found_page   = "index.html" # SPA fallback
  }

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD"]
    response_header = ["*"]
    max_age_seconds = 3600
  }

  labels = {
    environment = var.environment
    project     = "tiet-sync"
  }
}

# Allow public read access to static web assets
resource "google_storage_bucket_iam_member" "public_read" {
  bucket = google_storage_bucket.frontend.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}
