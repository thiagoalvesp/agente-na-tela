# O fluxo no código

[← Voltar ao README](../README.md)

Este guia segue um pedido real, **"Mostre só software no Nordeste nos últimos 6 meses"**, do clique até o gráfico mudar, e diz o que cada classe faz pelo caminho.

O agente nunca mexe na tela. Ele pede a ação, o navegador executa e devolve o resultado.

- [Visão geral](#visão-geral)
- [1. A página abre](#1-a-página-abre)
- [2. Você envia a mensagem](#2-você-envia-a-mensagem)
- [3. A API repassa](#3-a-api-repassa)
- [4. O agente decide](#4-o-agente-decide)
- [5. A ação roda na tela](#5-a-ação-roda-na-tela)
- [6. O agente termina](#6-o-agente-termina)
- [Outros pedidos](#outros-pedidos)

> [!TIP]
> Para entender o projeto lendo pouco, comece por três arquivos: [conversa.ts](../web/src/app/chat/conversa.ts) (o ciclo), [contexto.ts](../web/src/app/nucleo/contexto.ts) (a tela vista pelo agente) e [grafo.py](../agent/app/grafo.py) (a decisão e a pausa).

## Visão geral

```mermaid
sequenceDiagram
    participant C as Conversa
    participant T as ContextoDaTela
    participant F as FiltrosTela
    participant P as PainelStore
    participant A as chat.Proxy (Go)
    participant G as grafo (Python)
    C->>T: retrato()
    T-->>C: tela + ações
    C->>A: mensagem + retrato
    A->>G: repassa
    Note over G: modelo() pede filtros__mudar<br/>e tela() pausa
    G-->>C: ui_calls
    C->>T: executar()
    T->>F: mudarPeloAgente()
    F->>P: aplicar()
    Note over P: GET /api/vendas
    P-->>F: filtros aplicados
    F-->>C: resultado
    C->>T: retrato()
    T-->>C: tela nova
    C->>A: resultado + retrato novo
    A->>G: repassa
    Note over G: modelo() lê os números novos
    G-->>C: token… done
```

No Angular, quase tudo são classes. Em Go são structs e funções. No Python, as classes definem os dados, e o fluxo são funções.

## 1. A página abre

1. [main.ts](../web/src/main.ts) lê a lista de microfrontends (MFEs), e [bootstrap.ts](../web/src/bootstrap.ts) inicia o Angular.
2. [`App`](../web/src/app/app.ts) monta o menu, a tela e o chat. Também cria o `ContextoDaTela` antes de qualquer MFE aparecer.
3. [`ContextoDaTela`](../web/src/app/nucleo/contexto.ts) escuta o evento `agente:parte` e guarda cada parte da tela que se apresenta.
4. [`Pagina`](../web/src/app/app.routes.ts) abre espaço para o MFE da rota, com a tag `<mfe-parte>`.
5. [`MfeParte`](../web/src/app/nucleo/mfe-parte.ts) carrega o MFE. Se ele falhar, o agente recebe o motivo.
6. [`mfeAngular()`](../web/mfe/comum/angular.ts) cria o componente e publica o que ele mostra (`estado`) e o que sabe fazer (`ferramentas`).
7. [`Painel`](../web/mfe/painel/painel.ts) pede os dados ao [`PainelStore`](../web/mfe/painel/painel.store.ts) e encaixa dois sub-MFEs: [`FiltrosTela`](../web/mfe/painel/filtros/filtros.ts) e [`Grafico`](../web/mfe/painel/grafico/grafico.ts). Cada um repete os passos 5 e 6.

## 2. Você envia a mensagem

1. [`Chat.enviar()`](../web/src/app/chat/chat.ts) cuida do campo de texto e repassa para a `Conversa`.
2. [`Conversa.enviar()`](../web/src/app/chat/conversa.ts) comanda o ciclo: chama o agente, executa as ações e chama de novo, até ele responder só com texto.
3. [`ContextoDaTela.retrato()`](../web/src/app/nucleo/contexto.ts) espera a tela terminar de carregar e junta tudo: filtros, números do gráfico e ações disponíveis, como `filtros__mudar`.
4. A `Conversa` envia a mensagem e o retrato para `POST /api/chat`. O formato está em [O contrato do chat](arquitetura.md#o-contrato-do-chat).

## 3. A API repassa

1. [`Servidor.Rotas()`](../api/internal/servidor/servidor.go) direciona cada endereço para a sua função.
2. [`chat.Proxy()`](../api/internal/chat/chat.go) confere o tamanho e o JSON, chama o agente e devolve a resposta aos poucos. Não guarda nada.

## 4. O agente decide

1. [`Entrada`](../agent/app/main.py) valida o que chegou.
2. [`conversar()`](../agent/app/main.py) vê se a conversa está pausada, esperando uma ação, e roda o grafo.
3. [`modelo()`](../agent/app/grafo.py) envia ao OpenRouter as [instruções](../agent/app/prompt.py), o histórico com os retratos e as ações disponíveis.
4. [`rota()`](../agent/app/grafo.py) escolhe: se o modelo pediu uma ação, segue para `tela()`; senão, termina.
5. [`tela()`](../agent/app/grafo.py) pausa o grafo com `interrupt()`. O `DynamoDBSaver` guarda a conversa, e `conversar()` envia o evento `ui_calls` ao navegador.

## 5. A ação roda na tela

1. [`lerSSE()`](../web/src/app/chat/sse.ts) lê o evento e o entrega à `Conversa`.
2. [`ContextoDaTela.executar()`](../web/src/app/nucleo/contexto.ts) procura a parte que oferece `filtros__mudar`.
3. [`FiltrosTela.mudarPeloAgente()`](../web/mfe/painel/filtros/filtros.ts) confere os valores e chama o `aplicar` que recebeu do `Painel`.
4. [`PainelStore.aplicar()`](../web/mfe/painel/painel.store.ts) busca `GET /api/vendas` com os filtros novos.
5. [`Servidor.vendas()`](../api/internal/servidor/servidor.go) chama [`Base.Consultar()`](../api/internal/vendas/vendas.go), que filtra e soma os dados. Eles vêm do S3 e ficam na memória desde que a API sobe.
6. O `Grafico` recebe os dados novos e se redesenha. O chat mostra uma linha com o que mudou, como "✓ Filtros: região Nordeste, categoria Software".

## 6. O agente termina

1. A `Conversa` devolve o resultado com um **retrato novo da tela**.
2. `conversar()` retoma o grafo de onde ele parou, e `modelo()` lê os números novos.
3. O texto chega em eventos `token`, e `done` encerra o ciclo.

Se o modelo pedir outra ação, as etapas 4 e 5 se repetem.

## Outros pedidos

**Trocar de tela.** O próprio `ContextoDaTela` faz isso, com a ação `abrir_tela`.

**Preencher a proposta.** O caminho é o mesmo, mas a ação cai em [`FormularioStore.preencher()`](../web/mfe/proposta/formulario/formulario.store.ts). Ele testa cada valor no validador do campo e recusa os inválidos.

**Salvar a proposta.** O agente não tem essa ação; só o seu clique salva.

1. [`FormularioStore.salvar()`](../web/mfe/proposta/formulario/formulario.store.ts) envia os dados.
2. [`Servidor.criarProposta()`](../api/internal/servidor/servidor.go) recebe, e [`Dados.Validar()`](../api/internal/propostas/propostas.go) confere tudo de novo.
3. [`Repositorio.Criar()`](../api/internal/propostas/propostas.go) grava no DynamoDB.
4. [`Proposta`](../web/mfe/proposta/proposta.ts) avisa [`Recentes`](../web/mfe/proposta/recentes/recentes.ts), que recarrega a lista.
