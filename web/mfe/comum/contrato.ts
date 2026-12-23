/**
 * Contrato entre os microfrontends e o shell.
 *
 * Tudo passa pelo DOM, nada por memória compartilhada. Um serviço Angular único deixaria de ser
 * único assim que um MFE usasse outra versão do Angular, e o agente perderia o contexto dele sem
 * nenhum erro. Por isso este arquivo não importa Angular: cada MFE embute a própria cópia.
 */

/** O que um MFE devolve ao agente depois de uma ação. `resumo` aparece no chat. */
export interface Resposta {
  ok: boolean;
  content: unknown;
  resumo: string;
}

/** Uma ação que o MFE oferece ao agente. `parameters` é JSON Schema. */
export interface Ferramenta {
  name: string;
  description: string;
  parameters: object;
  executar(args: Record<string, unknown>): Promise<Resposta>;
}

/** O que cada MFE conta ao agente sobre si. Vale igual para MFE e sub-MFE. */
export interface Parte {
  id: string;
  titulo: string;
  /** Retrato do que o usuário vê nesta parte. Não inclua o que os sub-MFEs já contam. */
  estado?(): unknown;
  /** Resolve quando a parte terminou de carregar e de se redesenhar. */
  pronta(): Promise<unknown>;
  ferramentas?: Ferramenta[];
  /** Motivo de a parte não estar disponível. */
  erro?: string;
}

/** O que o módulo `./montar` de cada MFE exporta. */
export type Montar = (el: HTMLElement, entrada: unknown) => Promise<Montagem>;
export interface Montagem {
  /** Recebe dados novos do MFE que o contém. */
  atualizar(entrada: unknown): void;
  desmontar(): void;
}

export const EVENTO_PARTE = 'agente:parte';

/** Publica a parte. O evento sobe pela página até o shell, por quantos MFEs houver no caminho. */
export function publicar(el: HTMLElement, parte: Parte): void {
  el.dispatchEvent(new CustomEvent(EVENTO_PARTE, { bubbles: true, composed: true, detail: parte }));
}

export const falha = (erro: string): Resposta => ({ ok: false, content: { erro }, resumo: erro });
