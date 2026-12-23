# Ambiente local: dados e API Gateway, dentro do emulador. Aplicado pelo Docker Compose.

terraform {
  required_version = ">= 1.10"
  backend "local" {}
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

variable "endpoint" {
  description = "Endereço do emulador AWS."
  type        = string
  default     = "http://localhost:4566"
}

# Endpoints e credenciais fixos: este ambiente nunca alcança uma conta real.
provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true
  s3_use_path_style           = true

  endpoints {
    apigateway = var.endpoint
    dynamodb   = var.endpoint
    s3         = var.endpoint
    sts        = var.endpoint
  }
}

module "dados" {
  source      = "../../modules/dados"
  nome        = "poc-agente"
  bucket      = "poc-agente-dados"
  descartavel = true
}

# O id e a chave são fixos para o nginx local (web/nginx.conf) saber o endereço.
module "gateway" {
  source  = "../../modules/gateway"
  nome    = "poc-agente"
  destino = "http://api:8080"
  chave   = "somente-no-emulador-local"
  tags    = { "floci:override-id" = "pocagente" }
}
