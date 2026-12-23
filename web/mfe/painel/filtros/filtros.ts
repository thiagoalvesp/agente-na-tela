import { Component, computed, input, signal } from '@angular/core';
import { ComAgente } from '../../comum/angular';
import { Resposta, falha } from '../../comum/contrato';
import { CATEGORIAS, Filtros, REGIOES, ROTULOS } from '../../comum/dominio';
import { mes } from '../../comum/formato';

const OPCOES: Partial<Record<keyof Filtros, string[]>> = {
  regiao: ['Todas', ...REGIOES],
  categoria: ['Todas', ...CATEGORIAS],
  metrica: ['receita', 'pedidos'],
  quebra: ['nenhuma', 'regiao', 'categoria'],
};
const NOMES: Record<keyof Filtros, string> = {
  de: 'de',
  ate: 'até',
  regiao: 'região',
  categoria: 'categoria',
  metrica: 'métrica',
  quebra: 'quebra',
};

/** O que o painel entrega. `aplicar` responde só depois que os dados novos chegam. */
interface Entrada {
  filtros: Filtros;
  intervalo: [string, string] | null;
  aplicar(mudanca: Partial<Filtros>): Promise<{ filtros: Filtros; erro?: undefined } | { erro: string }>;
}

/** Sub-MFE do painel. Mostra os filtros e deixa o agente mudá-los; quem busca os dados é o painel. */
@Component({
  selector: 'mfe-filtros',
  host: { role: 'group', 'aria-label': 'Filtros' },
  template: `
    @for (f of campos(); track f.campo) {
      <label [class.realce]="realce().has(f.campo)">
        <span>{{ f.rotulo }}</span>
        <select #s (change)="mudar(f.campo, s)">
          @for (o of f.opcoes; track o.valor) {
            <option [value]="o.valor" [selected]="o.valor === entrada().filtros[f.campo]">{{ o.texto }}</option>
          }
        </select>
      </label>
    }
  `,
  styleUrl: './filtros.css',
})
export class FiltrosTela implements ComAgente {
  readonly entrada = input.required<Entrada>();
  /** Filtros que o agente acabou de mudar. */
  readonly realce = signal<ReadonlySet<string>>(new Set());
  private apagarRealce?: ReturnType<typeof setTimeout>;

  readonly agente = {
    titulo: 'Filtros do painel',
    estado: () => this.entrada().filtros,
    ferramentas: [
      {
        name: 'mudar',
        description:
          'Muda os filtros do painel de vendas. Envie somente os filtros que devem mudar; os outros ficam como estão. ' +
          'Para tirar um filtro, use "Todas" ou "nenhuma". quebra divide o gráfico em uma linha por região ou categoria.',
        parameters: {
          type: 'object',
          properties: {
            de: { type: 'string', description: 'Mês inicial, AAAA-MM' },
            ate: { type: 'string', description: 'Mês final, AAAA-MM' },
            ...Object.fromEntries(
              Object.entries(OPCOES).map(([k, v]) => [k, { type: 'string', enum: v }]),
            ),
          },
          additionalProperties: false,
        },
        executar: (args: Record<string, unknown>) => this.mudarPeloAgente(args),
      },
    ],
  };

  protected readonly campos = computed(() => {
    const [min, max] = this.entrada().intervalo ?? ['', ''];
    const meses = intervalo(min, max).map((m) => ({ valor: m, texto: mes(m) }));
    const lista = (c: keyof Filtros) => OPCOES[c]!.map((x) => ({ valor: x, texto: ROTULOS[x] ?? x }));
    return [
      { campo: 'de', rotulo: 'De', opcoes: meses },
      { campo: 'ate', rotulo: 'Até', opcoes: meses },
      { campo: 'regiao', rotulo: 'Região', opcoes: lista('regiao') },
      { campo: 'categoria', rotulo: 'Categoria', opcoes: lista('categoria') },
      { campo: 'metrica', rotulo: 'Métrica', opcoes: lista('metrica') },
      { campo: 'quebra', rotulo: 'Quebrar por', opcoes: lista('quebra') },
    ] as { campo: keyof Filtros; rotulo: string; opcoes: { valor: string; texto: string }[] }[];
  });

  protected async mudar(campo: keyof Filtros, s: HTMLSelectElement): Promise<void> {
    const r = await this.entrada().aplicar({ [campo]: s.value });
    if (r.erro !== undefined) s.value = this.entrada().filtros[campo];
  }

  private async mudarPeloAgente(args: Record<string, unknown>): Promise<Resposta> {
    const mudanca: Record<string, string> = {};
    for (const [campo, v] of Object.entries(args)) {
      if (!(campo in NOMES) || typeof v !== 'string') return falha(`Filtro inválido: ${campo}`);
      const opcoes = OPCOES[campo as keyof Filtros];
      if (opcoes && !opcoes.includes(v)) return falha(`${campo} deve ser um de: ${opcoes.join(', ')}`);
      mudanca[campo] = v;
    }
    const campos = Object.keys(mudanca) as (keyof Filtros)[];
    if (!campos.length) return falha('Nenhum filtro informado.');

    const r = await this.entrada().aplicar(mudanca as Partial<Filtros>);
    if (r.erro !== undefined) return falha(r.erro);
    this.realcar(campos);
    const f = r.filtros;
    const texto = (c: keyof Filtros) =>
      `${NOMES[c]} ${c === 'de' || c === 'ate' ? mes(f[c]) : (ROTULOS[f[c]] ?? f[c])}`;
    return { ok: true, content: { filtros: f }, resumo: 'Filtros: ' + campos.map(texto).join(', ') };
  }

  private realcar(campos: string[]): void {
    clearTimeout(this.apagarRealce);
    this.realce.set(new Set(campos));
    this.apagarRealce = setTimeout(() => this.realce.set(new Set()), 4000);
  }
}

function intervalo(min: string, max: string): string[] {
  const meses: string[] = [];
  if (!min) return meses;
  let [a, m] = min.split('-').map(Number);
  for (let atual = min; atual <= max; ) {
    meses.push(atual);
    if (++m > 12) [a, m] = [a + 1, 1];
    atual = `${a}-${String(m).padStart(2, '0')}`;
  }
  return meses;
}
