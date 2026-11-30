# ECR Repository for Backend API Container
resource "aws_ecr_repository" "backend" {
  name                 = "tiet-sync-backend"
  image_tag_mutability = "MUTABLE"
  force_delete         = true

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Name        = "tiet-sync-backend"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# ECS Cluster
resource "aws_ecs_cluster" "main" {
  name = "tiet-sync-${var.environment}-cluster"

  setting {
    name  = "containerInsights"
    value = "disabled" # Kept disabled for lower CloudWatch costs
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-cluster"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# CloudWatch Log Group
resource "aws_cloudwatch_log_group" "ecs" {
  name              = "/ecs/tiet-sync-${var.environment}"
  retention_in_days = 7

  tags = {
    Name        = "tiet-sync-${var.environment}-logs"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# IAM Role: ECS Task Execution Role (Pull image, read secrets, push logs)
resource "aws_iam_role" "ecs_execution" {
  name = "tiet-sync-${var.environment}-ecs-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Project     = "tiet-sync"
    Environment = var.environment
  }
}

resource "aws_iam_role_policy_attachment" "ecs_execution" {
  role       = aws_iam_role.ecs_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Allow Execution Role to read Secrets Manager secrets
resource "aws_iam_policy" "secrets_access" {
  name        = "tiet-sync-${var.environment}-secrets-access"
  description = "Allow ECS task execution role to read database, JWT, and admin secrets"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue"]
        Resource = [var.secrets_arn]
      }
    ]
  })

  tags = {
    Project     = "tiet-sync"
    Environment = var.environment
  }
}

resource "aws_iam_role_policy_attachment" "secrets_access" {
  role       = aws_iam_role.ecs_execution.name
  policy_arn = aws_iam_policy.secrets_access.arn
}

# IAM Role: ECS Task Role (Runtime permissions: S3 file upload/read/delete)
resource "aws_iam_role" "ecs_task" {
  name = "tiet-sync-${var.environment}-ecs-task-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Project     = "tiet-sync"
    Environment = var.environment
  }
}

resource "aws_iam_policy" "s3_access" {
  name        = "tiet-sync-${var.environment}-s3-access"
  description = "Allow backend container to read, write, and delete files in S3 uploads bucket"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:PutObject",
          "s3:GetObject",
          "s3:DeleteObject",
          "s3:ListBucket"
        ]
        Resource = [
          var.s3_bucket_arn,
          "${var.s3_bucket_arn}/*"
        ]
      }
    ]
  })

  tags = {
    Project     = "tiet-sync"
    Environment = var.environment
  }
}

resource "aws_iam_role_policy_attachment" "s3_access" {
  role       = aws_iam_role.ecs_task.name
  policy_arn = aws_iam_policy.s3_access.arn
}

locals {
  resolved_image = var.container_image != "" ? var.container_image : "${aws_ecr_repository.backend.repository_url}:latest"
}

# ECS Task Definition (0.25 vCPU / 0.5 GB Fargate)
resource "aws_ecs_task_definition" "app" {
  family                   = "tiet-sync-${var.environment}-backend"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([
    {
      name      = "backend"
      image     = local.resolved_image
      essential = true

      portMappings = [
        {
          containerPort = var.app_port
          hostPort      = var.app_port
          protocol      = "tcp"
        }
      ]

      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = tostring(var.app_port) },
        { name = "CLIENT_URL", value = var.client_url },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "STORAGE_BUCKET", value = var.s3_bucket_name },
        { name = "AWS_REGION", value = var.aws_region },
        { name = "LOG_LEVEL", value = "info" }
      ]

      secrets = [
        {
          name      = "DATABASE_URL"
          valueFrom = "${var.secrets_arn}:DATABASE_URL::"
        },
        {
          name      = "JWT_SECRET"
          valueFrom = "${var.secrets_arn}:JWT_SECRET::"
        },
        {
          name      = "ADMIN_EMAIL"
          valueFrom = "${var.secrets_arn}:ADMIN_EMAIL::"
        },
        {
          name      = "ADMIN_PASSWORD"
          valueFrom = "${var.secrets_arn}:ADMIN_PASSWORD::"
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.ecs.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "backend"
        }
      }

      healthCheck = {
        command     = ["CMD-SHELL", "curl -f http://localhost:5050/api/ready || exit 1"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 15
      }
    }
  ])

  tags = {
    Name        = "tiet-sync-${var.environment}-backend-task"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# ECS Service
resource "aws_ecs_service" "app" {
  name            = "tiet-sync-${var.environment}-service"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.app.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.subnet_ids
    security_groups  = [var.ecs_security_group_id]
    assign_public_ip = var.assign_public_ip
  }

  load_balancer {
    target_group_arn = var.target_group_arn
    container_name   = "backend"
    container_port   = var.app_port
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-service"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}
