# Desenvolvimento

[← Voltar ao README](../README.md)

- [Editar com recarga automática](#editar-com-recarga-automática)
- [Testes](#testes)
- [Configuração](#configuração)
- [Problemas comuns](#problemas-comuns)

## Editar com recarga automática

Você precisa do Node 24 e do Compose no ar, que fornece a API e o agente.

```bash
cd web
npm ci
npm start
```

O shell abre em <http://localhost:4300> e recarrega sozinho. Para editar também um MFE, diga o nome dele:

```bash
npm start -- grafico
```

Ele é recompilado a cada mudança. Recarregue a página para ver.

Mudou a API ou o agente? Recrie só esse serviço, com `docker compose up --build -d api` ou `docker compose up --build -d agente`.

## Testes

Nenhum deles chama o modelo nem gasta créditos.

| Parte | Comando | Precisa de |
|---|---|---|
| Tela e MFEs | `cd web && npm ci && npm test` | Node 24 |
| API | `cd api && go test ./...` | Go 1.26 |
| Agente | `cd agent && uv run pytest` | [uv](https://docs.astral.sh/uv/) |

## Configuração

Tudo fica no arquivo `.env`, copiado de [.env.example](../.env.example).

| Variável | Padrão | Para quê |
|---|---|---|
| `OPENROUTER_API_KEY` | obrigatória | Chave do [OpenRouter](https://openrouter.ai/keys) |
| `OPENROUTER_MODEL` | `anthropic/claude-haiku-5.5` | Modelo usado. Precisa aceitar chamada de ferramentas |
| `PORTA_WEB` | `4200` | Porta da tela |
| `PORTA_API` | `8090` | Porta da API, usada por `npm start` |
| `PORTA_AWS` | `4566` | Porta do emulador |

Para mudar os dados de vendas, edite e rode `python scripts/gerar_vendas.py`. Depois, com o Compose no ar, envie o arquivo novo ao emulador e reinicie a API:

```bash
docker compose up infra
docker compose restart api
```

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| `defina OPENROUTER_API_KEY no arquivo .env` | Crie o `.env` e preencha a chave |
| "A chave do OpenRouter é inválida ou não foi configurada." | Confira a chave e recrie o agente com `docker compose up -d agente` |
| "A conta do OpenRouter está sem créditos." | Adicione créditos no OpenRouter |
| "O modelo configurado não existe no OpenRouter." | Confira `OPENROUTER_MODEL` |
| "Muitos pedidos em pouco tempo." | Espere alguns segundos: é o limite do API Gateway |
| `port is already allocated` | Mude a porta no `.env` |
| "Esta parte da tela não carregou." | Um MFE falhou. Recarregue a página e veja o console do navegador |
