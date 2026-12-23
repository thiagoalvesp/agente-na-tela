import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { ComAgente } from '../../comum/angular';
import { CATEGORIAS, REGIOES, ROTULOS, Serie, Vendas } from '../../comum/dominio';
import { curto, mes, valor } from '../../comum/formato';

const ALTURA = 300;
const M = { cima: 12, direita: 18, baixo: 28, esquerda: 52 };

/** Sub-MFE do painel. Desenha os dados que recebe e conta ao agente o que está desenhado. */
@Component({
  selector: 'mfe-grafico',
  host: { class: 'cartao' },
  template: `
    <h2>{{ titulo() }}</h2>
    <p class="sub">
      {{ mes(filtros().de) }} a {{ mes(filtros().ate) }} · região: {{ filtros().regiao }} · categoria:
      {{ filtros().categoria }} · dados fictícios
    </p>

    @if (series().length > 1) {
      <ul class="legenda">
        @for (s of series(); track s.nome) {
          <li><i [style.background]="cor(s.nome)"></i>{{ s.nome }}</li>
        }
      </ul>
    }

    <div class="area" #area (pointerleave)="foco.set(null)">
      <svg
        [attr.width]="largura()"
        [attr.height]="altura"
        role="img"
        tabindex="0"
        [attr.aria-label]="descricao()"
        (pointermove)="apontar($event)"
        (keydown.arrowRight)="mover(1, $event)"
        (keydown.arrowLeft)="mover(-1, $event)"
        (blur)="foco.set(null)"
      >
        @for (t of escala(); track t) {
          <line class="grade" [class.base]="t === 0" [attr.x1]="m.esquerda" [attr.x2]="largura() - m.direita" [attr.y1]="y(t)" [attr.y2]="y(t)" />
          <text class="eixo" [attr.x]="m.esquerda - 8" [attr.y]="y(t) + 4" text-anchor="end">{{ curto(t) }}</text>
        }
        @for (r of rotulos(); track r.i) {
          <text class="eixo" [attr.x]="x(r.i)" [attr.y]="altura - 8" text-anchor="middle">{{ r.texto }}</text>
        }
        @if (foco() !== null) {
          <line class="mira" [attr.x1]="x(foco()!)" [attr.x2]="x(foco()!)" [attr.y1]="m.cima" [attr.y2]="altura - m.baixo" />
        }
        @for (s of series(); track s.nome) {
          <path [attr.d]="caminho(s)" [style.stroke]="cor(s.nome)" />
          <circle [attr.cx]="x(ponto())" [attr.cy]="y(s.valores[ponto()])" r="4.5" [style.fill]="cor(s.nome)" />
        }
      </svg>

      @if (foco() !== null) {
        <div class="dica" [style.left.px]="x(foco()!)" [class.esquerda]="x(foco()!) > largura() / 2">
          <b>{{ mes(meses()[foco()!]) }}</b>
          @for (s of series(); track s.nome) {
            <span><i [style.background]="cor(s.nome)"></i><strong>{{ valor(s.valores[foco()!], metrica()) }}</strong> {{ s.nome }}</span>
          }
        </div>
      }
    </div>

    <details>
      <summary>Ver em tabela</summary>
      <div class="rolagem">
        <table>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              @for (s of series(); track s.nome) { <th scope="col">{{ s.nome }}</th> }
            </tr>
          </thead>
          <tbody>
            @for (me of meses(); track me; let i = $index) {
              <tr>
                <th scope="row">{{ mes(me) }}</th>
                @for (s of series(); track s.nome) { <td>{{ valor(s.valores[i], metrica()) }}</td> }
              </tr>
            }
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              @for (s of series(); track s.nome) { <td>{{ valor(s.total, metrica()) }}</td> }
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  `,
  styleUrl: './grafico.css',
})
export class Grafico implements ComAgente {
  readonly entrada = input.required<Pick<Vendas, 'filtros' | 'meses' | 'series'>>();
  protected readonly filtros = computed(() => this.entrada().filtros);
  protected readonly meses = computed(() => this.entrada().meses);
  protected readonly series = computed(() => this.entrada().series);
  protected readonly metrica = computed(() => this.filtros().metrica);

  readonly agente = {
    titulo: 'Gráfico de vendas por mês',
    estado: () => ({
      unidade: this.metrica() === 'receita' ? 'reais' : 'pedidos',
      linhas: this.series().map((s) => ({
        nome: s.nome,
        total: s.total,
        variacao_vs_periodo_anterior_pct: s.variacao_pct,
        valores: Object.fromEntries(this.meses().map((m, i) => [m, s.valores[i]])),
      })),
    }),
  };

  protected readonly altura = ALTURA;
  protected readonly m = M;
  protected readonly curto = curto;
  protected readonly mes = mes;
  protected readonly valor = valor;
  protected readonly titulo = computed(() => {
    const { metrica, quebra } = this.filtros();
    const divisao = quebra === 'nenhuma' ? '' : ` e ${ROTULOS[quebra].toLowerCase()}`;
    return `${ROTULOS[metrica]} por mês${divisao}`;
  });
  protected readonly largura = signal(720);
  /** Índice do mês apontado. Volta a nulo quando o período muda. */
  protected readonly foco = linkedSignal<string[], number | null>({
    source: this.meses,
    computation: () => null,
  });
  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');

  /** Marcador no mês apontado; sem apontar, no último. */
  protected readonly ponto = computed(() => this.foco() ?? this.meses().length - 1);
  protected readonly escala = computed(() =>
    escalaRedonda(Math.max(1, ...this.series().flatMap((s) => s.valores))),
  );
  protected readonly rotulos = computed(() => {
    const n = this.meses().length;
    const salto = Math.max(1, Math.ceil((n * 54) / (this.largura() - M.esquerda - M.direita)));
    return this.meses()
      .map((me, i) => ({ i, texto: mes(me) }))
      .filter(({ i }) => (n - 1 - i) % salto === 0);
  });
  protected readonly descricao = computed(
    () =>
      `Gráfico de linhas de ${mes(this.meses()[0])} a ${mes(this.meses().at(-1)!)}. ` +
      this.series()
        .map((s) => `${s.nome}: total ${valor(s.total, this.metrica())}`)
        .join('; ') +
      '. Use as setas para percorrer os meses.',
  );

  constructor() {
    const destruir = inject(DestroyRef);
    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => this.largura.set(Math.max(280, e.contentRect.width)));
      ro.observe(this.area().nativeElement);
      destruir.onDestroy(() => ro.disconnect());
    });
  }

  /** A cor é da região ou categoria, não da posição: filtrar não repinta ninguém. */
  protected cor(nome: string): string {
    const i = Math.max(REGIOES.indexOf(nome), CATEGORIAS.indexOf(nome), 0);
    return `var(--serie-${i + 1})`;
  }

  protected x(i: number): number {
    const util = this.largura() - M.esquerda - M.direita;
    const n = this.meses().length;
    return M.esquerda + (n === 1 ? util / 2 : (i * util) / (n - 1));
  }

  protected y(v: number): number {
    const topo = this.escala().at(-1)!;
    return ALTURA - M.baixo - (v / topo) * (ALTURA - M.baixo - M.cima);
  }

  protected caminho(s: Serie): string {
    return s.valores
      .map((v, i) => `${i ? 'L' : 'M'}${this.x(i).toFixed(1)} ${this.y(v).toFixed(1)}`)
      .join('');
  }

  protected apontar(e: PointerEvent): void {
    const px = e.clientX - this.area().nativeElement.getBoundingClientRect().left;
    const n = this.meses().length;
    const passo = (this.largura() - M.esquerda - M.direita) / Math.max(1, n - 1);
    this.foco.set(Math.min(n - 1, Math.max(0, Math.round((px - M.esquerda) / passo))));
  }

  protected mover(d: number, e: Event): void {
    e.preventDefault();
    const n = this.meses().length;
    this.foco.update((f) => (f === null ? n - 1 : Math.min(n - 1, Math.max(0, f + d))));
  }
}

/** De 0 até um teto redondo, em passos de 1, 2 ou 5 × 10ⁿ. */
export function escalaRedonda(max: number): number[] {
  const bruto = max / 5;
  const p = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= bruto)!;
  return Array.from({ length: Math.ceil(max / passo) + 1 }, (_, i) => i * passo);
}
