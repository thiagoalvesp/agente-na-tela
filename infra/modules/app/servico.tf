# Uma tarefa Fargate com dois contêineres: a API (Go) recebe o tráfego e fala
# com o agente (LangGraph) por localhost. O agente não fica exposto na rede.

resource "aws_ecr_repository" "imagens" {
  for_each             = toset(["api", "agente"])
  name                 = "${var.nome}-${each.key}"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = true
  image_scanning_configuration {
    scan_on_push = true
  }
}

# O valor entra pela CLI, para não ficar gravado no estado do Terraform.
resource "aws_secretsmanager_secret" "openrouter" {
  name                    = "${var.nome}/openrouter"
  recovery_window_in_days = 0
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${var.nome}"
  retention_in_days = 14
}

data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execucao" {
  name               = "${var.nome}-execucao"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "execucao" {
  role       = aws_iam_role.execucao.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "execucao" {
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.openrouter.arn]
  }
}

resource "aws_iam_role_policy" "execucao" {
  name   = "segredo"
  role   = aws_iam_role.execucao.id
  policy = data.aws_iam_policy_document.execucao.json
}

resource "aws_iam_role" "tarefa" {
  name               = "${var.nome}-tarefa"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "tarefa" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${var.dados.bucket_arn}/${var.dados.chave_vendas}"]
  }
  statement {
    actions   = ["dynamodb:PutItem", "dynamodb:Query"]
    resources = [var.dados.tabela_propostas_arn]
  }
  statement {
    actions = [
      "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem",
      "dynamodb:Query", "dynamodb:BatchGetItem", "dynamodb:BatchWriteItem",
    ]
    resources = [var.dados.tabela_conversas_arn]
  }
}

resource "aws_iam_role_policy" "tarefa" {
  name   = "dados"
  role   = aws_iam_role.tarefa.id
  policy = data.aws_iam_policy_document.tarefa.json
}

resource "aws_ecs_cluster" "principal" {
  name = var.nome
}

locals {
  logs = {
    for nome in ["api", "agente"] : nome => {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.app.name
        awslogs-region        = var.regiao
        awslogs-stream-prefix = nome
      }
    }
  }
}

resource "aws_ecs_task_definition" "app" {
  family                   = var.nome
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execucao.arn
  task_role_arn            = aws_iam_role.tarefa.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name         = "api"
      image        = "${aws_ecr_repository.imagens["api"].repository_url}:${var.versao}"
      essential    = true
      portMappings = [{ containerPort = 8080, protocol = "tcp" }]
      environment = [
        { name = "AWS_REGION", value = var.regiao },
        { name = "AGENTE_URL", value = "http://127.0.0.1:8000" },
        { name = "BUCKET_DADOS", value = var.dados.bucket },
        { name = "CHAVE_VENDAS", value = var.dados.chave_vendas },
        { name = "TABELA_PROPOSTAS", value = var.dados.tabela_propostas },
      ]
      logConfiguration = local.logs["api"]
    },
    {
      name      = "agente"
      image     = "${aws_ecr_repository.imagens["agente"].repository_url}:${var.versao}"
      essential = true
      environment = [
        { name = "AWS_DEFAULT_REGION", value = var.regiao },
        { name = "OPENROUTER_MODEL", value = var.modelo },
        { name = "TABELA_CONVERSAS", value = var.dados.tabela_conversas },
      ]
      secrets          = [{ name = "OPENROUTER_API_KEY", valueFrom = aws_secretsmanager_secret.openrouter.arn }]
      logConfiguration = local.logs["agente"]
    },
  ])
}

resource "aws_ecs_service" "app" {
  name            = var.nome
  cluster         = aws_ecs_cluster.principal.id
  task_definition = aws_ecs_task_definition.app.arn
  desired_count   = var.ativo ? 1 : 0
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.publica[*].id
    security_groups  = [aws_security_group.tarefas.id]
    assign_public_ip = true
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 8080
  }
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  depends_on = [aws_lb_listener.http]
}
