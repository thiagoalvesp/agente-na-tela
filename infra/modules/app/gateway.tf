# O API Gateway chega ao ALB por dentro da VPC. O ALB não tem endereço público.

resource "aws_security_group" "vpc_link" {
  name_prefix = "${var.nome}-vpc-link-"
  description = "Saida do API Gateway para o ALB"
  vpc_id      = aws_vpc.principal.id
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_egress_rule" "vpc_link_alb" {
  security_group_id            = aws_security_group.vpc_link.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

resource "aws_apigatewayv2_vpc_link" "alb" {
  name               = var.nome
  security_group_ids = [aws_security_group.vpc_link.id]
  subnet_ids         = aws_subnet.publica[*].id
}

module "gateway" {
  source  = "../gateway"
  nome    = var.nome
  destino = "http://${aws_lb.api.dns_name}"
  vpc_link = {
    id      = aws_apigatewayv2_vpc_link.alb.id
    alb_arn = aws_lb.api.arn
  }
}
