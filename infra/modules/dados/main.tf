# Recursos usados tanto no emulador quanto na AWS: base de vendas e tabelas.

terraform {
  required_providers {
    aws = { source = "hashicorp/aws" }
  }
}

variable "nome" {
  type = string
}

variable "bucket" {
  type = string
}

variable "descartavel" {
  description = "Permite destruir o bucket com objetos dentro."
  type        = bool
  default     = false
}

resource "aws_s3_bucket" "dados" {
  bucket        = var.bucket
  force_destroy = var.descartavel
}

resource "aws_s3_bucket_public_access_block" "dados" {
  bucket                  = aws_s3_bucket.dados.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_object" "vendas" {
  bucket       = aws_s3_bucket.dados.id
  key          = "dados/vendas.csv"
  source       = "${path.module}/sementes/vendas.csv"
  source_hash  = filemd5("${path.module}/sementes/vendas.csv")
  content_type = "text/csv"
}

resource "aws_dynamodb_table" "propostas" {
  name         = "${var.nome}-propostas"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }
}

# Esquema exigido pelo DynamoDBSaver (langgraph-checkpoint-aws).
resource "aws_dynamodb_table" "conversas" {
  name         = "${var.nome}-conversas"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "PK"
  range_key    = "SK"

  attribute {
    name = "PK"
    type = "S"
  }
  attribute {
    name = "SK"
    type = "S"
  }
  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

output "bucket" {
  value = aws_s3_bucket.dados.id
}

output "bucket_arn" {
  value = aws_s3_bucket.dados.arn
}

output "chave_vendas" {
  value = aws_s3_object.vendas.key
}

output "tabela_propostas" {
  value = aws_dynamodb_table.propostas.name
}

output "tabela_propostas_arn" {
  value = aws_dynamodb_table.propostas.arn
}

output "tabela_conversas" {
  value = aws_dynamodb_table.conversas.name
}

output "tabela_conversas_arn" {
  value = aws_dynamodb_table.conversas.arn
}
