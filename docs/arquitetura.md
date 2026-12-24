# Arquitetura

[← Voltar ao README](../README.md)

- [O caminho de um pedido](#o-caminho-de-um-pedido)
- [O contrato do chat](#o-contrato-do-chat)
- [O grafo do agente](#o-grafo-do-agente)
- [API](#api)
- [Dados](#dados)
- [API Gateway](#api-gateway)
- [Decisões](#decisões)

## O caminho de um pedido

1. Você escreve no chat. O shell espera a tela terminar de carregar e tira um **retrato**: o que cada parte mostra e quais ações oferece.
2. A API em Go recebe a mensagem com o retrato e repassa ao agente.
3. O agente manda o histórico e as ações ao modelo. O modelo responde com texto ou pede uma ação.
4. Se pedir uma ação, o agente salva a conversa, **pausa** e devolve o pedido ao navegador.
5. O navegador executa a ação na tela real e envia o resultado com um retrato novo. O agente retoma do ponto em que parou.
6. Quando não há mais ações, a resposta aparece no chat aos poucos.

O mesmo caminho, classe por classe, está em [O fluxo no código](fluxo.md).

## O contrato do chat

O navegador envia tudo para `POST /api/chat`:

```jsonc
{
  "thread_id": "8d75bcc3-…",          // uma por conversa
  "message": "Mostre só o Nordeste",  // ou "tool_results", nunca os dois
  "screen": {
    "partes": [
      {
        "id": "painel",
        "titulo": "Painel de vendas",
        "estado": { "resumo": { "receita": 24553122 } },
        "partes": [
          { "id": "filtros", "titulo": "Filtros do painel", "estado": { "regiao": "Todas" } }
        ]
      }
    ]
  },
  "tools": [
    { "name": "filtros__mudar", "description": "…", "parameters": { /* JSON Schema */ } }
  ]
}
```

A resposta chega em eventos (SSE):

| Evento | Significado |
|---|---|
| `token` | Mais um pedaço do texto da resposta |
| `ui_calls` | Ações para a tela executar. O navegador responde com `tool_results` |
| `done` | Fim |
| `error` | Falhou, com uma mensagem pronta para mostrar |

## O grafo do agente

```mermaid
flowchart LR
    I((início)) --> M[modelo]
    M -->|pediu ação| T["tela<br/>pausa até o navegador responder"]
    T --> M
    M -->|respondeu| F((fim))
```

O nó `tela` não executa nada no servidor. Ele chama `interrupt()` do LangGraph, que grava a conversa no DynamoDB e libera o processo.

- **Até 8 idas ao modelo por pedido.** Na última, o modelo não pode mais pedir ações.
- **Até 12 pedidos no histórico.** Os mais antigos saem inteiros, nunca pela metade.
- **O texto da tela é tratado como dado.** O prompt manda ignorar ordens vindas dela, e um texto digitado não consegue fechar o bloco que a delimita. Isso reduz o risco de o modelo ser enganado, mas não o elimina.

O código está em [grafo.py](../agent/app/grafo.py) e [prompt.py](../agent/app/prompt.py).

## API

| Rota | O que faz |
|---|---|
| `GET /api/vendas` | Consulta as vendas. Filtros: `de`, `ate`, `regiao`, `categoria`, `metrica`, `quebra` |
| `GET /api/propostas` | Lista as 10 últimas propostas |
| `POST /api/propostas` | Valida e grava uma proposta |
| `POST /api/chat` | Repassa a conversa ao agente |
| `GET /healthz` | Diz se a API está no ar |

## Dados

| Onde | O quê |
|---|---|
| S3, `dados/vendas.csv` | Vendas fictícias de 24 meses. A API lê o arquivo ao iniciar e guarda em memória |
| DynamoDB, `propostas` | Propostas salvas |
| DynamoDB, `conversas` | Estado das conversas, com expiração em 7 dias |

## API Gateway

```mermaid
flowchart LR
    subgraph AWS
        direction LR
        CF[CloudFront] --> GA[API Gateway] -->|VPC Link| ALB[ALB privado] --> A1[API]
    end
    subgraph Local
        direction LR
        NG[nginx] --> GL[API Gateway do emulador] --> A2[API]
        NG -.->|só o chat| A2
    end
```

- **Exige uma chave (`x-api-key`).** O CloudFront e o nginx a acrescentam. Quem chama o gateway direto recebe 403. Ela não identifica usuários e não substitui o login.
- **Tem limites:** 20 chamadas por segundo no total e 2 por segundo no chat, somando todos os usuários. Acima disso, a tela mostra "Muitos pedidos em pouco tempo".
- **Rota nova na API não exige mudança nele**, desde que comece com `/api/`.
- **O chat local não passa por ele.** O Floci guarda a resposta inteira antes de entregar, e o texto deixaria de aparecer aos poucos.

Para chamar o gateway local direto:

```bash
curl -H "x-api-key: somente-no-emulador-local" http://localhost:4566/restapis/pocagente/v1/_user_request_/api/vendas
```

## Decisões

| Decisão | Motivo |
|---|---|
| Ações no navegador, não no servidor | O agente opera a mesma tela que você vê, com as mesmas regras, e só confirma o que aconteceu de fato |
| Cada retrato da tela fica no histórico | Só com o retrato atual, o modelo desmentia respostas que estavam certas em 18 de 20 conversas de teste. Com o histórico, em nenhuma das 20 |
| O agente não salva | Gravar é decisão de uma pessoa |
| REST API, não HTTP API, no gateway | Só a REST API entrega a resposta aos poucos, e o chat depende disso |
| API e agente na mesma tarefa do Fargate | O agente não fica exposto na rede |
| Sub-redes públicas, sem NAT | O NAT custaria mais que o resto da PoC. Só o ALB consegue entrar nas tarefas |
| Floci, não LocalStack | O LocalStack passou a exigir conta em 2026. Para trocar, mude a imagem do serviço `emulador` no Compose |
