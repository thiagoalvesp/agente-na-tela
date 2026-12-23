terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
  # Para trabalhar em equipe, configure aqui um backend "s3" com use_lockfile = true.
}

variable "regiao" {
  type    = string
  default = "us-east-1"
}

variable "nome" {
  type    = string
  default = "poc-agente"
}

variable "ativo" {
  description = "Falso cria tudo sem tarefas rodando; ligue depois de publicar as imagens e a chave."
  type        = bool
  default     = false
}

variable "versao" {
  description = "Tag das imagens publicadas no ECR."
  type        = string
  default     = "v1"
}

variable "modelo" {
  description = "Modelo do OpenRouter. Precisa aceitar chamada de ferramentas."
  type        = string
  default     = "anthropic/claude-haiku-5.5"
}

provider "aws" {
  region = var.regiao
  default_tags {
    tags = { Projeto = var.nome, Origem = "terraform" }
  }
}

data "aws_caller_identity" "atual" {}

module "dados" {
  source      = "../../modules/dados"
  nome        = var.nome
  bucket      = "${var.nome}-dados-${data.aws_caller_identity.atual.account_id}"
  descartavel = true
}

module "app" {
  source     = "../../modules/app"
  nome       = var.nome
  regiao     = var.regiao
  bucket_web = "${var.nome}-web-${data.aws_caller_identity.atual.account_id}"
  ativo      = var.ativo
  versao     = var.versao
  modelo     = var.modelo
  dados      = module.dados
}

output "url" {
  value = module.app.url
}

output "ecr" {
  value = module.app.ecr
}

output "segredo_openrouter" {
  value = module.app.segredo_openrouter
}

output "bucket_web" {
  value = module.app.bucket_web
}

output "distribuicao" {
  value = module.app.distribuicao
}
