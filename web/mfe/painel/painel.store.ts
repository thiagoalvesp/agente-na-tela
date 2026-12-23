import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Filtros, Vendas } from '../comum/dominio';

/** `filtros` traz como a tela ficou. Com `erro`, nada mudou. */
export type Aplicado = { filtros: Filtros; erro?: undefined } | { erro: string };

/** Filtros e dados do painel. Vive fora do componente para sobreviver à troca de tela. */
@Injectable({ providedIn: 'root' })
export class PainelStore {
  private readonly http = inject(HttpClient);
  private pedido = 0;

  readonly filtros = signal<Filtros>({
    de: '',
    ate: '',
    regiao: 'Todas',
    categoria: 'Todas',
    metrica: 'receita',
    quebra: 'regiao',
  });
  readonly dados = signal<Vendas | null>(null);
  readonly carregando = signal(false);
  readonly erro = signal('');

  async aplicar(mudanca: Partial<Filtros>): Promise<Aplicado> {
    const pedido = ++this.pedido;
    this.carregando.set(true);
    try {
      const dados = await firstValueFrom(
        this.http.get<Vendas>('/api/vendas', { params: { ...this.filtros(), ...mudanca } }),
      );
      if (pedido === this.pedido) {
        this.dados.set(dados);
        this.filtros.set(dados.filtros);
        this.erro.set('');
      }
      return { filtros: dados.filtros };
    } catch (e) {
      const erro: string =
        (e instanceof HttpErrorResponse && e.error?.erro) || 'Não foi possível carregar as vendas.';
      if (pedido === this.pedido) this.erro.set(erro);
      return { erro };
    } finally {
      if (pedido === this.pedido) this.carregando.set(false);
    }
  }
}
