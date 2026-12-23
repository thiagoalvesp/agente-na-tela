import { ApplicationRef, DestroyRef, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EVENTO_PARTE, Ferramenta, Parte, Resposta, falha } from '../../../mfe/comum/contrato';

export interface Chamada {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/** Cada tela é um MFE com o mesmo nome. Os sub-MFEs não aparecem aqui: o shell os descobre. */
export const TELAS = [
  { id: 'painel', titulo: 'Painel de vendas', descricao: 'gráfico de vendas por mês, com filtros' },
  { id: 'proposta', titulo: 'Nova proposta', descricao: 'formulário para criar proposta comercial' },
] as const;

/** Tempo máximo de espera por uma parte lenta. Depois disso, ela vai ao agente como `carregando`. */
const ESPERA_MS = 8000;

interface Registro {
  /** Único na página, e o mesmo enquanto a parte existir. */
  chave: string;
  parte: Parte;
  pronta: boolean;
}

/** Junta o que os MFEs contam sobre si e entrega ao agente uma tela só, com todos os níveis. */
@Injectable({ providedIn: 'root' })
export class ContextoDaTela {
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly partes = new Map<Element, Registro>();

  private readonly abrirTela: Ferramenta = {
    name: 'abrir_tela',
    description:
      'Abre outra tela do sistema. Telas: ' +
      TELAS.map((t) => `${t.id} (${t.titulo}: ${t.descricao})`).join('; '),
    parameters: {
      type: 'object',
      properties: { tela: { type: 'string', enum: TELAS.map((t) => t.id) } },
      required: ['tela'],
    },
    executar: async (args) => {
      const alvo = TELAS.find((t) => t.id === args['tela']);
      if (!alvo) return falha(`Tela desconhecida: ${args['tela']}`);
      await this.router.navigateByUrl('/' + alvo.id);
      await this.assentar();
      const aberta = this.filhas(null).find(([, r]) => r.parte.id === alvo.id)?.[1];
      if (!aberta || aberta.parte.erro) return falha(`Não foi possível abrir ${alvo.titulo}.`);
      return { ok: true, content: { tela_aberta: alvo.id }, resumo: `Abriu ${alvo.titulo}` };
    },
  };

  constructor() {
    const ouvir = (e: Event) =>
      this.registrar(e.composedPath()[0] as Element, (e as CustomEvent<Parte>).detail);
    document.addEventListener(EVENTO_PARTE, ouvir);
    inject(DestroyRef).onDestroy(() => document.removeEventListener(EVENTO_PARTE, ouvir));
  }

  /** A tela inteira neste momento, depois que todas as partes terminaram de atualizar. */
  async retrato() {
    await this.assentar();
    return {
      screen: { partes: this.arvore(null) },
      tools: this.ferramentas().map(({ name, description, parameters }) => ({
        name,
        description,
        parameters,
      })),
    };
  }

  async executar(c: Chamada): Promise<Resposta> {
    const f = this.ferramentas().find((f) => f.name === c.name);
    if (!f) return falha(`A ação ${c.name} não existe na tela aberta.`);
    try {
      return await f.executar(c.args ?? {});
    } catch (e) {
      console.error(e);
      return falha('A tela não conseguiu executar a ação.');
    }
  }

  private registrar(el: Element, parte: Parte): void {
    // Quem saiu da página sai do contexto, mesmo que o MFE não avise.
    for (const antigo of this.partes.keys()) if (!antigo.isConnected) this.partes.delete(antigo);
    const usadas = [...this.partes].filter(([outro]) => outro !== el).map(([, r]) => r.chave);
    let chave = parte.id;
    for (let n = 2; usadas.includes(chave); n++) chave = `${parte.id}-${n}`;
    this.partes.set(el, { chave, parte, pronta: false });
  }

  /** Partes diretamente dentro de `mae` (nulo: as que não estão dentro de nenhuma). */
  private filhas(mae: Element | null): [Element, Registro][] {
    return [...this.partes].filter(([el]) => el.isConnected && this.mae(el) === mae);
  }

  private mae(el: Element): Element | null {
    let no: Node | null = el;
    while ((no = no.parentNode ?? (no as ShadowRoot).host ?? null)) {
      if (this.partes.has(no as Element)) return no as Element;
    }
    return null;
  }

  private arvore(mae: Element | null): object[] {
    return this.filhas(mae).map(([el, { chave, parte, pronta }]) => {
      const dentro = this.arvore(el);
      return {
        id: chave,
        titulo: parte.titulo,
        ...(parte.erro ? { erro: parte.erro } : estadoDe(parte)),
        ...(pronta ? {} : { carregando: true }),
        ...(dentro.length ? { partes: dentro } : {}),
      };
    });
  }

  /** O nome leva a chave da parte: dois MFEs podem ter ações com o mesmo nome. */
  private ferramentas(): Ferramenta[] {
    const daTela = [...this.partes].flatMap(([el, { chave, parte }]) =>
      el.isConnected
        ? (parte.ferramentas ?? []).map((f) => ({
            ...f,
            name: `${chave}__${f.name}`,
            executar: (args: Record<string, unknown>) => f.executar(args),
          }))
        : [],
    );
    return [this.abrirTela, ...daTela];
  }

  private async assentar(): Promise<void> {
    let relogio: ReturnType<typeof setTimeout>;
    const prazo = new Promise<void>((r) => (relogio = setTimeout(r, ESPERA_MS)));
    await Promise.race([this.app.whenStable(), prazo]);
    await this.assentarFilhas(null, prazo);
    clearTimeout(relogio!);
  }

  /** De cima para baixo, porque os dados descem do MFE para os sub-MFEs dele. */
  private async assentarFilhas(mae: Element | null, prazo: Promise<void>): Promise<void> {
    await Promise.all(
      this.filhas(mae).map(async ([el]) => {
        // Ao carregar, o MFE troca o registro provisório pelo dele: espera os dois.
        let anterior: Registro | undefined;
        for (let r = this.partes.get(el); r && r !== anterior; r = this.partes.get(el)) {
          anterior = r;
          r.pronta = await Promise.race([espera(r.parte), prazo.then(() => false)]);
        }
        await this.assentarFilhas(el, prazo);
      }),
    );
  }
}

/** Verdadeiro quando a parte termina, bem ou mal. */
async function espera(parte: Parte): Promise<boolean> {
  try {
    await parte.pronta();
  } catch (e) {
    console.error(e);
  }
  return true;
}

/** Um MFE com defeito não pode derrubar o contexto dos outros. */
function estadoDe(parte: Parte): { estado?: unknown; erro?: string } {
  try {
    const estado = parte.estado?.();
    return estado === undefined ? {} : { estado: JSON.parse(JSON.stringify(estado)) };
  } catch (e) {
    console.error(e);
    return { erro: 'Esta parte da tela não conseguiu informar o que mostra.' };
  }
}
