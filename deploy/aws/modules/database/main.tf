# Security Group for RDS PostgreSQL (in isolated subnets)
resource "aws_security_group" "rds" {
  name        = "tiet-sync-${var.environment}-rds-sg"
  description = "Allow inbound PostgreSQL traffic strictly from ECS backend tasks"
  vpc_id      = var.vpc_id

  ingress {
    description     = "PostgreSQL from ECS Backend Tasks"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [var.ecs_security_group_id]
  }

  egress {
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-rds-sg"
    Environment = var.environment
  }
}

# RDS PostgreSQL Instance
resource "aws_db_instance" "postgres" {
  identifier           = "tiet-sync-${var.environment}-postgres"
  engine               = "postgres"
  engine_version       = "16.3"
  instance_class       = var.instance_class
  allocated_storage    = var.allocated_storage
  max_allocated_storage = 100
  storage_type         = "gp3"
  storage_encrypted    = true

  db_name  = var.db_name
  username = var.db_user
  password = var.db_password

  db_subnet_group_name   = var.db_subnet_group_name
  vpc_security_group_ids = [aws_security_group.rds.id]
  publicly_accessible    = false

  backup_retention_period = 7
  backup_window           = "03:00-04:00"
  maintenance_window      = "Mon:04:00-Mon:05:00"

  auto_minor_version_upgrade = true
  skip_final_snapshot        = var.environment != "production"
  final_snapshot_identifier  = "tiet-sync-${var.environment}-final-snapshot"

  deletion_protection = var.environment == "production"

  tags = {
    Name        = "tiet-sync-${var.environment}-postgres"
    Environment = var.environment
    Project     = "TIET-Sync"
  }
}
