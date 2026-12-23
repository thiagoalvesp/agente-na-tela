terraform {
  required_providers {
    aws = { source = "hashicorp/aws" }
  }
}

variable "nome" {
  type = string
}

variable "regiao" {
  type = string
}

variable "bucket_web" {
  type = string
}

variable "ativo" {
  type = bool
}

variable "versao" {
  type = string
}

variable "modelo" {
  type = string
}

variable "dados" {
  description = "Saídas do módulo dados."
  type = object({
    bucket               = string
    bucket_arn           = string
    chave_vendas         = string
    tabela_propostas     = string
    tabela_propostas_arn = string
    tabela_conversas     = string
    tabela_conversas_arn = string
  })
}

output "url" {
  value = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "ecr" {
  value = { for k, r in aws_ecr_repository.imagens : k => r.repository_url }
}

output "segredo_openrouter" {
  value = aws_secretsmanager_secret.openrouter.name
}

output "bucket_web" {
  value = aws_s3_bucket.web.id
}

output "distribuicao" {
  value = aws_cloudfront_distribution.web.id
}
