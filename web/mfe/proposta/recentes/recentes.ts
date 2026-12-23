import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, signal } from '@angular/core';
import { ComAgente } from '../../comum/angular';
import { dia, valor } from '../../comum/formato';

interface Proposta {
  id: string;
  cliente: string;
  regiao: string;
  categoria: string;
  valor: number;
  desconto: number;
  entrega: string;
}

/** Sub-MFE da proposta. Lista as últimas propostas salvas. */
@Component({
  selector: 'mfe-recentes',
  host: { class: 'cartao' },
  template: `
    <h2>Últimas propostas</h2>
    @if (erro()) {
      <p class="erro" role="alert">{{ erro() }}</p>
    } @else if (lista().length) {
      <div class="rolagem">
        <table>
          <thead>
            <tr>
              <th scope="col">Número</th>
              <th scope="col">Cliente</th>
              <th scope="col">Região</th>
              <th scope="col">Categoria</th>
              <th scope="col" class="n">Valor</th>
              <th scope="col" class="n">Desconto</th>
              <th scope="col" class="n">Entrega</th>
            </tr>
          </thead>
          <tbody>
            @for (p of lista(); track p.id) {
              <tr>
                <td>{{ p.id }}</td>
                <td>{{ p.cliente }}</td>
                <td>{{ p.regiao }}</td>
                <td>{{ p.categoria }}</td>
                <td class="n">{{ valor(p.valor, 'receita') }}</td>
                <td class="n">{{ p.desconto }}%</td>
                <td class="n">{{ dia(p.entrega) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <p class="vazio">Nenhuma proposta salva ainda.</p>
    }
  `,
  styleUrl: './recentes.css',
})
export class Recentes implements ComAgente {
  private readonly http = inject(HttpClient);
  /** Quantas propostas foram salvas nesta visita. Cada mudança recarrega a lista. */
  readonly entrada = input.required<number>();
  protected readonly lista = signal<Proposta[]>([]);
  protected readonly erro = signal('');
  protected readonly valor = valor;
  protected readonly dia = dia;

  readonly agente = {
    titulo: 'Últimas propostas salvas',
    estado: () =>
      this.erro()
        ? { erro: this.erro() }
        : {
            propostas: this.lista().map(
              ({ id, cliente, regiao, categoria, valor, desconto, entrega }) => ({
                id, cliente, regiao, categoria, valor, desconto, entrega,
              }),
            ),
          },
  };

  constructor() {
    effect((limpar) => {
      this.entrada();
      const pedido = this.http.get<Proposta[]>('/api/propostas').subscribe({
        next: (l) => {
          this.lista.set(l);
          this.erro.set('');
        },
        error: () => this.erro.set('Não foi possível carregar as propostas salvas.'),
      });
      limpar(() => pedido.unsubscribe());
    });
  }
}
