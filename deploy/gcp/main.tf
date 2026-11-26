terraform {
  required_version = ">= 1.5.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.30"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# 1. Storage: Uploads GCS Bucket
module "storage" {
  source      = "./modules/storage"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  bucket_name = var.gcs_uploads_bucket_name
}

# 2. Database: Cloud SQL for PostgreSQL 16
module "database" {
  source      = "./modules/database"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  db_password = var.db_password
}

# 3. Secrets Manager: DATABASE_URL & JWT_SECRET
module "secrets" {
  source       = "./modules/secrets"
  project_id   = var.project_id
  environment  = var.environment
  database_url = module.database.database_url
  jwt_secret   = var.jwt_secret
}

# 4. Compute: Cloud Run Service
module "compute" {
  source                    = "./modules/compute"
  project_id                = var.project_id
  region                    = var.region
  environment               = var.environment
  image_uri                 = var.image_uri
  database_url_secret_id    = module.secrets.database_url_secret_id
  jwt_secret_id             = module.secrets.jwt_secret_id
  cloud_sql_connection_name = module.database.instance_connection_name
  gcs_bucket_name           = module.storage.bucket_name
  client_url                = module.frontend.website_url
}

# 5. Frontend: Static Website Bucket
module "frontend" {
  source      = "./modules/frontend"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  bucket_name = var.gcs_frontend_bucket_name
}
