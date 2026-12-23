import { CUSTOM_ELEMENTS_SCHEMA, Component, computed, inject } from '@angular/core';
import { ComAgente } from '../comum/angular';
import { Filtros, ROTULOS } from '../comum/dominio';
import { dinheiroCurto, percentual, valor } from '../comum/formato';
import { PainelStore } from './painel.store';

/** MFE do painel: busca os dados e os entrega a dois sub-MFEs, os filtros e o gráfico. */
@Component({
  selector: 'mfe-painel',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <mfe-parte nome="filtros" [entrada]="paraFiltros()"></mfe-parte>

    @if (loja.erro()) {
      <p class="aviso" role="alert">{{ loja.erro() }}</p>
    }

    @if (loja.dados(); as d) {
      <div class="conteudo" [class.carregando]="loja.carregando()" [attr.aria-busy]="loja.carregando()">
        <dl class="numeros">
          <div><dt>Receita</dt><dd>{{ dinheiroCurto(d.resumo.receita) }}</dd></div>
          <div><dt>Pedidos</dt><dd>{{ valor(d.resumo.pedidos, 'pedidos') }}</dd></div>
          <div><dt>Ticket médio</dt><dd>{{ valor(d.resumo.ticket_medio, 'receita') }}</dd></div>
          <div>
            <dt>{{ ROTULOS[d.filtros.metrica] }} vs. período anterior</dt>
            <dd>
              @if (d.resumo.variacao_pct !== null) {
                <span aria-hidden="true">{{ d.resumo.variacao_pct < 0 ? '↓' : '↑' }}</span>
                {{ percentual(d.resumo.variacao_pct) }}
              } @else {
                <small>sem base anterior</small>
              }
            </dd>
          </div>
        </dl>
        <mfe-parte nome="grafico" [entrada]="d"></mfe-parte>
      </div>
    }
  `,
  styleUrl: './painel.css',
})
export class Painel implements ComAgente {
  protected readonly loja = inject(PainelStore);
  protected readonly ROTULOS = ROTULOS;
  protected readonly valor = valor;
  protected readonly dinheiroCurto = dinheiroCurto;
  protected readonly percentual = percentual;

  protected readonly paraFiltros = computed(() => ({
    filtros: this.loja.filtros(),
    intervalo: this.loja.dados()?.intervalo ?? null,
    aplicar: (mudanca: Partial<Filtros>) => this.loja.aplicar(mudanca),
  }));

  readonly agente = {
    titulo: 'Painel de vendas',
    estado: () => {
      const d = this.loja.dados();
      if (!d) return { erro: this.loja.erro() || 'Os dados ainda não carregaram.' };
      const { variacao_pct, ...resumo } = d.resumo;
      return {
        meses_disponiveis: { de: d.intervalo[0], ate: d.intervalo[1] },
        resumo: { ...resumo, variacao_vs_periodo_anterior_pct: variacao_pct },
      };
    },
  };

  constructor() {
    this.loja.aplicar({});
  }
}
