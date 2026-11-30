data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = length(var.availability_zones) >= 2 ? slice(var.availability_zones, 0, 2) : slice(data.aws_availability_zones.available.names, 0, 2)
}

# VPC
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "tiet-sync-${var.environment}-vpc"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# Internet Gateway for Public Subnets
resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name        = "tiet-sync-${var.environment}-igw"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# Public Subnets (ALB and, when NAT is disabled, ECS Fargate tasks behind strict SG)
resource "aws_subnet" "public" {
  count                   = length(var.public_subnet_cidrs)
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidrs[count.index]
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = true

  tags = {
    Name        = "tiet-sync-${var.environment}-public-${local.azs[count.index]}"
    Environment = var.environment
    Project     = "tiet-sync"
    Type        = "Public"
  }
}

# Route Table for Public Subnets
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.igw.id
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-public-rt"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

resource "aws_route_table_association" "public" {
  count          = length(aws_subnet.public)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# Optional Elastic IP & NAT Gateway (disabled by default to save ~$32/month)
resource "aws_eip" "nat" {
  count  = var.enable_nat_gateway ? 1 : 0
  domain = "vpc"

  tags = {
    Name        = "tiet-sync-${var.environment}-nat-eip"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

resource "aws_nat_gateway" "nat" {
  count         = var.enable_nat_gateway ? 1 : 0
  allocation_id = aws_eip.nat[0].id
  subnet_id     = aws_subnet.public[0].id

  tags = {
    Name        = "tiet-sync-${var.environment}-nat"
    Environment = var.environment
    Project     = "tiet-sync"
  }

  depends_on = [aws_internet_gateway.igw]
}

# Private Subnets (Optional app tier when NAT enabled)
resource "aws_subnet" "private" {
  count             = length(var.private_subnet_cidrs)
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.private_subnet_cidrs[count.index]
  availability_zone = local.azs[count.index]

  tags = {
    Name        = "tiet-sync-${var.environment}-private-${local.azs[count.index]}"
    Environment = var.environment
    Project     = "tiet-sync"
    Type        = "Private-App"
  }
}

resource "aws_route_table" "private" {
  count  = var.enable_nat_gateway ? 1 : 0
  vpc_id = aws_vpc.main.id

  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.nat[0].id
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-private-rt"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

resource "aws_route_table_association" "private" {
  count          = var.enable_nat_gateway ? length(aws_subnet.private) : 0
  subnet_id      = aws_subnet.private[count.index].id
  route_table_id = aws_route_table.private[0].id
}

# Database Subnets (Isolated private subnets, No public route)
resource "aws_subnet" "database" {
  count             = length(var.database_subnet_cidrs)
  vpc_id            = aws_vpc.main.id
  cidr_block        = var.database_subnet_cidrs[count.index]
  availability_zone = local.azs[count.index]

  tags = {
    Name        = "tiet-sync-${var.environment}-db-${local.azs[count.index]}"
    Environment = var.environment
    Project     = "tiet-sync"
    Type        = "Isolated-Database"
  }
}

resource "aws_db_subnet_group" "rds" {
  name       = "tiet-sync-${var.environment}-db-subnet-group"
  subnet_ids = aws_subnet.database[*].id

  tags = {
    Name        = "tiet-sync-${var.environment}-db-subnet-group"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# Security Group for Application Load Balancer
resource "aws_security_group" "alb" {
  name        = "tiet-sync-${var.environment}-alb-sg"
  description = "Allow inbound HTTP/HTTPS traffic to ALB"
  vpc_id      = aws_vpc.main.id

  ingress {
    description      = "HTTP from CloudFront / web"
    from_port        = 80
    to_port          = 80
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  ingress {
    description      = "HTTPS from anywhere"
    from_port        = 443
    to_port          = 443
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  egress {
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-alb-sg"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# Security Group for ECS Tasks (Only accepts port 5050 from ALB)
resource "aws_security_group" "ecs_tasks" {
  name        = "tiet-sync-${var.environment}-ecs-tasks-sg"
  description = "Allow inbound traffic strictly from ALB to ECS tasks on port 5050"
  vpc_id      = aws_vpc.main.id

  ingress {
    description     = "Port 5050 from ALB"
    from_port       = 5050
    to_port         = 5050
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }

  egress {
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-ecs-tasks-sg"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# Application Load Balancer
resource "aws_lb" "main" {
  name               = "tiet-sync-${var.environment}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id

  enable_deletion_protection = false

  tags = {
    Name        = "tiet-sync-${var.environment}-alb"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# ALB Target Group pointing to port 5050 with /api/ready health check
resource "aws_lb_target_group" "app" {
  name        = "tiet-sync-${var.environment}-tg"
  port        = 5050
  protocol    = "HTTP"
  vpc_id      = aws_vpc.main.id
  target_type = "ip"

  health_check {
    enabled             = true
    path                = "/api/ready"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  deregistration_delay = 30

  tags = {
    Name        = "tiet-sync-${var.environment}-tg"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}

# ALB HTTP Listener
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }

  tags = {
    Name        = "tiet-sync-${var.environment}-alb-listener"
    Environment = var.environment
    Project     = "tiet-sync"
  }
}
