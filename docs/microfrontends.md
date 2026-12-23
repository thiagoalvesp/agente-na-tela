# Microfrontends

[← Voltar ao README](../README.md)

- [Estrutura](#estrutura)
- [Como o contexto chega ao agente](#como-o-contexto-chega-ao-agente)
- [Garantias](#garantias)
- [Criar um MFE](#criar-um-mfe)

## Estrutura

| MFE | Pasta | O que faz | Ações do agente |
|---|---|---|---|
| **shell** | [web/src](../web/src) | Chat, navegação e coleta do contexto | `abrir_tela` |
| **painel** | [web/mfe/painel](../web/mfe/painel) | Busca as vendas e mostra os totais | |
| ↳ **filtros** | [painel/filtros](../web/mfe/painel/filtros) | Período, região, categoria, métrica e quebra | `mudar` |
| ↳ **grafico** | [painel/grafico](../web/mfe/painel/grafico) | Gráfico de vendas por mês | |
| **proposta** | [web/mfe/proposta](../web/mfe/proposta) | Junta o formulário e a lista | |
| ↳ **formulario** | [proposta/formulario](../web/mfe/proposta/formulario) | Formulário da proposta | `preencher`, `limpar` |
| ↳ **recentes** | [proposta/recentes](../web/mfe/proposta/recentes) | Últimas propostas salvas | |

Cada um é compilado e publicado sozinho, com [Native Federation](https://native-federation.com/docs/v4/angular-adapter/). O navegador baixa o Angular uma vez só.

## Como o contexto chega ao agente

Cada MFE, em qualquer nível, dispara um evento na página dizendo o que mostra e o que sabe fazer. O evento sobe até o shell, que monta uma árvore pela posição de cada MFE:

```mermaid
flowchart BT
    filtros -->|evento| painel
    grafico -->|evento| painel
    painel -->|evento| shell
    shell ==>|"um retrato só, com todos os níveis"| agente([agente])
```

```json
{
  "partes": [
    {
      "id": "painel",
      "titulo": "Painel de vendas",
      "estado": { "resumo": { "receita": 24553122 } },
      "partes": [
        { "id": "filtros", "titulo": "Filtros do painel", "estado": { "regiao": "Todas" } },
        { "id": "grafico", "titulo": "Gráfico de vendas por mês", "estado": { "linhas": [] } }
      ]
    }
  ]
}
```

> [!IMPORTANT]
> **Nada passa por um serviço Angular compartilhado.** Se um MFE usar outra versão do Angular, a federação lhe dá uma cópia separada, sem avisar. Um serviço único viraria dois, e o contexto daquele MFE sumiria sem nenhum erro. O evento da página funciona com qualquer versão, e até sem Angular.

O contrato está em [contrato.ts](../web/mfe/comum/contrato.ts), e a coleta, em [contexto.ts](../web/src/app/nucleo/contexto.ts).

## Garantias

- **O retrato espera a tela terminar.** O shell espera cada MFE e depois os sub-MFEs dele, por até 8 segundos. Quem não termina vai marcado como `carregando`.
- **Nenhuma parte some.** Ela entra no contexto antes de carregar. Se falhar, o agente recebe o motivo em `erro`, e as outras seguem funcionando.
- **As ações não se confundem.** O nome leva o id da parte, como em `filtros__mudar`.
- **Trocar de tela não perde nada.** Os filtros e o rascunho da proposta continuam lá na volta.

Os testes disso estão em [mfes.spec.ts](../web/src/app/mfes.spec.ts).

## Criar um MFE

**1. Copie um que já existe.** Use `web/mfe/painel/filtros` e troque o nome em `montar.ts` e `federation.config.mjs`.

**2. Descreva-o para o agente.** No componente, preencha `agente`:

```ts
export class Novo implements ComAgente {
  readonly entrada = input<Dados>(); // o que vem do MFE que o contém

  readonly agente = {
    titulo: 'Nome que o agente vai ver',
    estado: () => ({ total: this.total() }), // só o que está na tela
    ferramentas: [
      {
        name: 'ordenar',
        description: 'Ordena a lista por uma coluna.',
        parameters: {
          type: 'object',
          properties: { coluna: { type: 'string', enum: ['nome', 'valor'] } },
          required: ['coluna'],
        },
        executar: async (args: Record<string, unknown>) => {
          // mude a tela e só então responda
          return { ok: true, content: { ordenado: args['coluna'] }, resumo: 'Ordenou a lista' };
        },
      },
    ],
  };
}
```

**3. Registre o nome** em [angular.json](../web/angular.json), copiando o bloco `filtros`, e em [federation.manifest.json](../web/public/federation.manifest.json).

**4. Coloque-o na tela:**

- **como sub-MFE**, no componente que o contém:

  ```html
  <mfe-parte nome="novo" [entrada]="dados()"></mfe-parte>
  ```

- **como tela**, com uma linha em `TELAS`, em [contexto.ts](../web/src/app/nucleo/contexto.ts).

O agente e a API não mudam.

> [!TIP]
> Um MFE sem Angular também serve: exporte `montar(el, entrada)` e chame `publicar(el, parte)`.

Os MFEs ficam hoje no mesmo repositório e no mesmo endereço. Para equipes separadas, mude os endereços em `federation.manifest.json`. Em outro domínio, libere o CORS; esse caso ainda não foi testado.
