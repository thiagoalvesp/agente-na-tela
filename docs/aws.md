# Publicar na AWS

[← Voltar ao README](../README.md)

> [!WARNING]
> **Não há login.** Quem tiver o endereço usa o agente e gasta seus créditos do OpenRouter. Os limites do API Gateway seguram picos, não o gasto. Antes de divulgar o endereço, coloque autenticação na API ([chat.go](../api/internal/chat/chat.go)) e um limite de gasto na chave do OpenRouter.

> [!CAUTION]
> **O ambiente cobra por hora, mesmo sem uso** (ALB, Fargate e IPs públicos). Quando terminar, [remova tudo](#remover-tudo).

- [Primeira publicação](#primeira-publicação)
- [Atualizar](#atualizar)
- [Remover tudo](#remover-tudo)
- [O que falta validar](#o-que-falta-validar)

## Primeira publicação

Você precisa do Terraform 1.10 ou mais novo, da AWS CLI conectada à sua conta, do Docker e do Node 24. Rode os comandos na raiz do projeto.

**1. Crie a infraestrutura.** O serviço começa desligado.

```bash
terraform -chdir=infra/envs/aws init
terraform -chdir=infra/envs/aws apply
```

No fim, o Terraform mostra os valores usados abaixo: `ecr`, `bucket_web` e `url`.

**2. Guarde a chave do OpenRouter.** Ela não passa pelo Terraform, para não ficar gravada no estado dele.

```bash
aws secretsmanager put-secret-value --region us-east-1 --secret-id poc-agente/openrouter --secret-string "<chave>"
```

**3. Publique as imagens da API e do agente.**

```bash
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <conta>.dkr.ecr.us-east-1.amazonaws.com

docker build --platform linux/amd64 -t <ecr.api>:v1 api
docker build --platform linux/amd64 -t <ecr.agente>:v1 agent
docker push <ecr.api>:v1
docker push <ecr.agente>:v1
```

**4. Publique a tela e os MFEs.**

```bash
npm --prefix web ci
npm --prefix web run build
aws s3 sync web/dist/web s3://<bucket_web> --delete --exclude "mfe/*" --cache-control no-cache
aws s3 sync web/dist/mfe s3://<bucket_web>/mfe --delete --cache-control no-cache
```

**5. Ligue o serviço** e abra o endereço mostrado em `url`.

```bash
terraform -chdir=infra/envs/aws apply -var ativo=true
```

## Atualizar

**Um MFE sozinho**, sem mexer nos outros:

```bash
npm --prefix web run build -- grafico
aws s3 sync web/dist/mfe/grafico s3://<bucket_web>/mfe/grafico --delete --cache-control no-cache
```

**A API ou o agente:** o ECR não aceita repetir uma versão. Publique **as duas** imagens com uma versão nova, como `v2`, e aplique:

```bash
terraform -chdir=infra/envs/aws apply -var ativo=true -var versao=v2
```

## Remover tudo

```bash
terraform -chdir=infra/envs/aws destroy
```

Isso apaga também as propostas e as conversas.

## O que falta validar

O Terraform foi aplicado só no emulador, que não confere permissões do IAM nem passa tráfego pelo VPC Link. Numa conta real, confira nesta ordem:

1. **O chat aparece aos poucos.** É o ponto com mais peças no caminho: CloudFront, API Gateway, VPC Link e ALB.
2. **As permissões do IAM** bastam para a API e o agente.
3. **Um MFE publicado de novo** aparece ao recarregar a página, sem ficar preso no cache do CloudFront.

E, antes de um uso real:

- **HTTPS até o ALB.** O trecho entre o API Gateway e o ALB usa HTTP, dentro da VPC. Com domínio próprio, use HTTPS.
- **Estado do Terraform protegido.** A chave do API Gateway fica gravada nele. Guarde-o em lugar restrito.
