# Sub-redes públicas sem NAT: as tarefas precisam sair para o OpenRouter, e o
# NAT custaria mais que o resto da PoC. Só o ALB consegue entrar nelas.

data "aws_availability_zones" "disponiveis" {
  state = "available"
  # Zonas em que o VPC Link do API Gateway não existe.
  exclude_zone_ids = ["use1-az3", "usw1-az2", "euw3-az2", "ape1-az1", "apne1-az3"]
}

resource "aws_vpc" "principal" {
  cidr_block           = "10.40.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = var.nome }
}

resource "aws_internet_gateway" "principal" {
  vpc_id = aws_vpc.principal.id
}

resource "aws_subnet" "publica" {
  count                   = 2
  vpc_id                  = aws_vpc.principal.id
  cidr_block              = cidrsubnet(aws_vpc.principal.cidr_block, 8, count.index)
  availability_zone       = data.aws_availability_zones.disponiveis.names[count.index]
  map_public_ip_on_launch = true
  tags                    = { Name = "${var.nome}-publica-${count.index}" }
}

resource "aws_route_table" "publica" {
  vpc_id = aws_vpc.principal.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.principal.id
  }
}

resource "aws_route_table_association" "publica" {
  count          = 2
  subnet_id      = aws_subnet.publica[count.index].id
  route_table_id = aws_route_table.publica.id
}

resource "aws_security_group" "alb" {
  name_prefix = "${var.nome}-alb-"
  description = "Entrada apenas pelo API Gateway"
  vpc_id      = aws_vpc.principal.id
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "alb_vpc_link" {
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.vpc_link.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

resource "aws_vpc_security_group_egress_rule" "alb_tarefas" {
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.tarefas.id
  ip_protocol                  = "tcp"
  from_port                    = 8080
  to_port                      = 8080
}

resource "aws_security_group" "tarefas" {
  name_prefix = "${var.nome}-tarefas-"
  description = "Entrada apenas pelo ALB"
  vpc_id      = aws_vpc.principal.id
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "tarefas_alb" {
  security_group_id            = aws_security_group.tarefas.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 8080
  to_port                      = 8080
}

resource "aws_vpc_security_group_egress_rule" "tarefas_https" {
  security_group_id = aws_security_group.tarefas.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

resource "aws_lb" "api" {
  name               = var.nome
  load_balancer_type = "application"
  internal           = true
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.publica[*].id
  idle_timeout       = 120 # o chat responde em streaming
}

resource "aws_lb_target_group" "api" {
  name                 = var.nome
  port                 = 8080
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = aws_vpc.principal.id
  deregistration_delay = 30
  health_check {
    path = "/healthz"
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}
