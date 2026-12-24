<div align="center">

# Agente na tela

**Um chat com um agente de IA que lê e opera a tela ao lado:<br>consulta gráficos, muda filtros e preenche formulários.**

![Angular 22](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![Go 1.26](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)
![Python 3.13](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?logo=langchain&logoColor=white)
![OpenRouter](https://img.shields.io/badge/OpenRouter-6566F1)
![Terraform](https://img.shields.io/badge/Terraform-AWS-844FBA?logo=terraform&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

[Rodar](#rodar) · [Como funciona](#como-funciona) · [Arquitetura](#arquitetura) · [Microfrontends](#microfrontends) · [Documentação](#documentação)

<img src="docs/imagens/demo.gif" alt="O agente responde sobre o gráfico, muda os filtros e preenche uma proposta" width="900">

<sub>Conversa real, com as esperas encurtadas. Os dados de vendas são fictícios.</sub>

</div>

> [!NOTE]
> É uma prova de conceito. Não há login, e o Terraform ainda não foi aplicado numa conta AWS real. Veja os [limites](#limites).

## O que ele faz

| Você pede | O agente |
|---|---|
| "Qual região mais cresceu no período?" | Lê o gráfico e responde com os números da tela |
| "Mostre só software no Nordeste nos últimos 6 meses" | Muda os filtros e comenta o resultado |
| "Crie uma proposta para a Padaria Aurora, R$ 48 mil, com 45% de desconto" | Abre a outra tela, preenche o que sabe e avisa que o desconto passou do limite |
| "O e-mail é compras@aurora.example e a região é a que mais cresceu no painel" | Lembra do gráfico que viu antes e completa o formulário |

Tudo o que o agente muda fica destacado em amarelo. Ele preenche, mas **não salva**: quem clica em **Salvar proposta** é você.

<table>
<tr>
<td width="50%">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/imagens/filtros-escuro.png">
<img src="docs/imagens/filtros-claro.png" alt="Painel de vendas com os filtros mudados pelo agente">
</picture>
</td>
<td width="50%">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/imagens/proposta-escuro.png">
<img src="docs/imagens/proposta-claro.png" alt="Formulário de proposta preenchido pelo agente">
</picture>
</td>
</tr>
<tr>
<td align="center"><sub>O agente muda os filtros e lê o gráfico novo</sub></td>
<td align="center"><sub>A tela recusa o desconto, e o agente explica</sub></td>
</tr>
</table>

## Rodar

Você precisa do [Docker](https://docs.docker.com/get-started/get-docker/) e de uma chave do [OpenRouter](https://openrouter.ai/keys).

```bash
git clone https://github.com/thiagoalvesp/agente-na-tela.git
cd agente-na-tela
cp .env.example .env        # preencha OPENROUTER_API_KEY
docker compose up --build
```

Abra <http://localhost:4200> e faça os pedidos da tabela acima, na ordem.

Para apagar os dados locais, use `docker compose down -v`.

## Como funciona

O agente não conhece nenhuma tela de antemão. A cada mensagem, a própria tela conta o que está mostrando e o que sabe fazer.

```mermaid
sequenceDiagram
    actor U as Você
    participant T as Tela (Angular)
    participant A as API (Go)
    participant G as Agente (LangGraph)
    participant M as Modelo (OpenRouter)
    U->>T: "Mostre só o Nordeste"
    T->>A: mensagem + retrato da tela + ações
    A->>G: repassa
    G->>M: histórico + ações
    M-->>G: filtros__mudar(regiao = Nordeste)
    Note over G: salva a conversa e pausa
    G-->>T: pede a ação
    Note over T: executa na tela real<br/>e espera os dados
    T->>G: resultado + retrato novo
    G->>M: continua
    M-->>U: resposta, aos poucos
```

- **As ações rodam no navegador.** O agente só diz que fez algo depois que a tela confirma. Se ela recusa, ele recebe o motivo.
- **A tela é a fonte dos números.** O agente é instruído a usar só o que está nela, e a dizer quando o dado não existe.
- **O servidor valida tudo de novo.** Nem o navegador nem o agente são confiáveis para gravar dados.

O passo a passo, classe por classe, está em [docs/fluxo.md](docs/fluxo.md).

## Arquitetura

```mermaid
flowchart TB
    U([Navegador]) --> CF[CloudFront]
    CF -->|páginas e MFEs| S3W[(S3)]
    CF -->|/api| GW["API Gateway"]
    GW -->|VPC Link| ALB[ALB privado]
    ALB --> API
    subgraph F [ECS Fargate]
        direction LR
        API[API em Go] --> AG[Agente LangGraph]
    end
    API --> D[("S3 e DynamoDB<br/>vendas e propostas")]
    AG --> C[("DynamoDB<br/>conversas")]
    AG --> OR([OpenRouter])
```

Na sua máquina, o Docker Compose sobe a mesma API e o mesmo agente. O nginx faz o papel do CloudFront, e o emulador [Floci](https://github.com/floci-io/floci) faz o do S3, do DynamoDB e do API Gateway, criados pelos mesmos módulos do Terraform.

Mais detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Microfrontends

A tela é dividida em dois microfrontends (MFEs), cada um com dois sub-MFEs. Todos são compilados e publicados separadamente, e o contexto de todos chega ao agente.

```mermaid
flowchart TB
    shell["<b>shell</b><br/>chat, navegação e contexto"]
    shell --> painel["<b>painel</b><br/>busca as vendas"]
    shell --> proposta["<b>proposta</b>"]
    painel --> filtros["<b>filtros</b><br/>ação: mudar"]
    painel --> grafico["<b>grafico</b>"]
    proposta --> formulario["<b>formulario</b><br/>ações: preencher, limpar"]
    proposta --> recentes["<b>recentes</b><br/>últimas propostas"]
```

Se um deles não carregar, os outros seguem funcionando, e o agente avisa que aquela parte está indisponível. Veja como isso funciona, e como criar um MFE, em [docs/microfrontends.md](docs/microfrontends.md).

## Pastas

```text
├── web/              Angular
│   ├── src/          shell: chat, navegação e coleta do contexto
│   └── mfe/          microfrontends das telas
├── api/              Go: vendas, propostas e repasse do chat
├── agent/            Python: grafo do LangGraph
├── infra/
│   ├── modules/      dados, gateway e app
│   └── envs/         local (emulador) e aws
├── scripts/          gerador dos dados fictícios
└── docs/
```

## Documentação

| Guia | Para quê |
|---|---|
| [Arquitetura](docs/arquitetura.md) | Entender o caminho de um pedido, o contrato do chat e as decisões |
| [O fluxo no código](docs/fluxo.md) | Seguir um pedido do clique à resposta, classe por classe |
| [Microfrontends](docs/microfrontends.md) | Ver como o contexto passa entre os MFEs e criar um novo |
| [Desenvolvimento](docs/desenvolvimento.md) | Rodar os testes, editar com recarga automática e trocar o modelo |
| [Publicar na AWS](docs/aws.md) | Subir, atualizar e remover o ambiente na nuvem |

## Limites

- **Sem login, cota por usuário ou auditoria.** Quem tiver o endereço usa o agente e gasta seus créditos do OpenRouter.
- **O conteúdo da tela vai para o OpenRouter**, inclusive o que for digitado no formulário. Com dados reais, avalie a LGPD e o provedor do modelo.
- **A AWS real ainda não foi testada.** O Terraform foi aplicado só no emulador. Veja [o que falta validar](docs/aws.md#o-que-falta-validar).
- **O modo que compila os MFEs é experimental**, segundo a própria [Native Federation](https://native-federation.com/docs/v4/angular-adapter/).
