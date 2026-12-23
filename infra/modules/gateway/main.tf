# API Gateway na frente da API em Go. Usado no emulador e na AWS.
#
# É uma REST API (v1) porque a HTTP API (v2) não transmite a resposta aos
# poucos, e o chat depende disso.

terraform {
  required_providers {
    aws = { source = "hashicorp/aws" }
  }
}

variable "nome" {
  type = string
}

variable "destino" {
  description = "Endereço da API em Go, sem barra no final."
  type        = string
}

variable "vpc_link" {
  description = "Caminho privado até o ALB. Nulo no emulador, que alcança a API direto."
  type        = object({ id = string, alb_arn = string })
  default     = null
}

variable "chave" {
  description = "Chave exigida em x-api-key. Nula deixa a AWS gerar."
  type        = string
  default     = null
  sensitive   = true
}

variable "tags" {
  type    = map(string)
  default = {}
}

locals {
  conexao = var.vpc_link == null ? "INTERNET" : "VPC_LINK"
}

resource "aws_api_gateway_rest_api" "api" {
  name = var.nome
  tags = var.tags
  endpoint_configuration {
    types = ["REGIONAL"]
  }
  lifecycle {
    ignore_changes = [tags["floci:override-id"]] # o emulador usa e descarta
  }
}

resource "aws_api_gateway_resource" "api" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_rest_api.api.root_resource_id
  path_part   = "api"
}

# /api/chat: resposta em streaming.

resource "aws_api_gateway_resource" "chat" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.api.id
  path_part   = "chat"
}

resource "aws_api_gateway_method" "chat" {
  rest_api_id      = aws_api_gateway_rest_api.api.id
  resource_id      = aws_api_gateway_resource.chat.id
  http_method      = "POST"
  authorization    = "NONE"
  api_key_required = true
}

resource "aws_api_gateway_integration" "chat" {
  rest_api_id             = aws_api_gateway_rest_api.api.id
  resource_id             = aws_api_gateway_resource.chat.id
  http_method             = aws_api_gateway_method.chat.http_method
  type                    = "HTTP_PROXY"
  integration_http_method = "POST"
  uri                     = "${var.destino}/api/chat"
  response_transfer_mode  = "STREAM"
  timeout_milliseconds    = 300000 # acima de 29 s só é aceito com STREAM
  connection_type         = local.conexao
  connection_id           = try(var.vpc_link.id, null)
  integration_target      = try(var.vpc_link.alb_arn, null)
}

# /api/*: todo o resto. Rota nova na API não exige mudança aqui.

resource "aws_api_gateway_resource" "resto" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.api.id
  path_part   = "{proxy+}"
}

resource "aws_api_gateway_method" "resto" {
  rest_api_id        = aws_api_gateway_rest_api.api.id
  resource_id        = aws_api_gateway_resource.resto.id
  http_method        = "ANY"
  authorization      = "NONE"
  api_key_required   = true
  request_parameters = { "method.request.path.proxy" = true }
}

resource "aws_api_gateway_integration" "resto" {
  rest_api_id             = aws_api_gateway_rest_api.api.id
  resource_id             = aws_api_gateway_resource.resto.id
  http_method             = aws_api_gateway_method.resto.http_method
  type                    = "HTTP_PROXY"
  integration_http_method = "ANY"
  uri                     = "${var.destino}/api/{proxy}"
  request_parameters      = { "integration.request.path.proxy" = "method.request.path.proxy" }
  connection_type         = local.conexao
  connection_id           = try(var.vpc_link.id, null)
  integration_target      = try(var.vpc_link.alb_arn, null)
}

# A tela mostra o campo "erro", como nas respostas da API.
resource "aws_api_gateway_gateway_response" "limite" {
  rest_api_id   = aws_api_gateway_rest_api.api.id
  response_type = "THROTTLED"
  status_code   = "429"
  response_templates = {
    "application/json" = jsonencode({ erro = "Muitos pedidos em pouco tempo. Tente de novo em instantes." })
  }
}

# O estágio só enxerga o que foi publicado: mudou uma rota, publica de novo.
resource "aws_api_gateway_deployment" "api" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  triggers = {
    rotas = sha1(jsonencode([filesha1("${path.module}/main.tf"), var.destino, var.vpc_link]))
  }
  depends_on = [
    aws_api_gateway_integration.chat,
    aws_api_gateway_integration.resto,
    aws_api_gateway_gateway_response.limite,
  ]
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_api_gateway_stage" "v1" {
  rest_api_id   = aws_api_gateway_rest_api.api.id
  deployment_id = aws_api_gateway_deployment.api.id
  stage_name    = "v1"
}

# A chave não identifica pessoas. Ela só garante que a chamada veio do
# CloudFront (ou do nginx local), que a acrescenta; direto no gateway dá 403.
# Por isso os limites abaixo são do sistema inteiro, não de cada usuário.

resource "aws_api_gateway_api_key" "entrada" {
  name  = "${var.nome}-entrada"
  value = var.chave
}

resource "aws_api_gateway_usage_plan" "entrada" {
  name = var.nome
  throttle_settings {
    rate_limit  = 20
    burst_limit = 40
  }
  api_stages {
    api_id = aws_api_gateway_rest_api.api.id
    stage  = aws_api_gateway_stage.v1.stage_name
    throttle {
      path        = "${aws_api_gateway_resource.chat.path}/${aws_api_gateway_method.chat.http_method}"
      rate_limit  = 2
      burst_limit = 5
    }
  }
}

resource "aws_api_gateway_usage_plan_key" "entrada" {
  key_id        = aws_api_gateway_api_key.entrada.id
  key_type      = "API_KEY"
  usage_plan_id = aws_api_gateway_usage_plan.entrada.id
}

output "id" {
  value = aws_api_gateway_rest_api.api.id
}

output "estagio" {
  value = aws_api_gateway_stage.v1.stage_name
}

output "chave" {
  value     = aws_api_gateway_api_key.entrada.value
  sensitive = true
}
