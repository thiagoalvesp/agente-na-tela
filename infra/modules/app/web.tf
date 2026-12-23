# CloudFront serve o Angular (S3) e a API (API Gateway) no mesmo domínio: sem CORS.

locals {
  # Políticas gerenciadas pela AWS (IDs fixos e públicos).
  cache_otimizado      = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  cache_desligado      = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  tudo_exceto_o_host   = "b689b0a8-53d0-40ab-baf2-68738e2966ac"
  cabecalhos_seguranca = "67f7725c-6f97-4210-82d7-5512b31e9d03"
}

resource "aws_s3_bucket" "web" {
  bucket        = var.bucket_web
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket                  = aws_s3_bucket.web.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_cloudfront_origin_access_control" "web" {
  name                              = var.nome
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_iam_policy_document" "web" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.web.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.web.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id
  policy = data.aws_iam_policy_document.web.json
}

# Rotas do Angular (/painel, /proposta) não existem no S3: servem o index.html.
resource "aws_cloudfront_function" "rotas" {
  name    = "${var.nome}-rotas"
  runtime = "cloudfront-js-2.0"
  code    = <<-JS
    function handler(event) {
      if (!event.request.uri.includes('.')) event.request.uri = '/index.html';
      return event.request;
    }
  JS
}

resource "aws_cloudfront_distribution" "web" {
  enabled             = true
  comment             = var.nome
  default_root_object = "index.html"
  price_class         = "PriceClass_All" # inclui as bordas no Brasil

  origin {
    origin_id                = "web"
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }
  origin {
    origin_id   = "api"
    domain_name = "${module.gateway.id}.execute-api.${var.regiao}.amazonaws.com"
    origin_path = "/${module.gateway.estagio}"
    custom_header {
      name  = "x-api-key" # sem ela o gateway recusa a chamada
      value = module.gateway.chave
    }
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 60
    }
  }

  default_cache_behavior {
    target_origin_id           = "web"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = local.cache_otimizado
    response_headers_policy_id = local.cabecalhos_seguranca
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.rotas.arn
    }
  }
  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = "api"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = local.cache_desligado
    origin_request_policy_id = local.tudo_exceto_o_host
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}
