import { Injectable, inject, signal } from '@angular/core';
import { Chamada, ContextoDaTela } from '../nucleo/contexto';
import { lerSSE } from './sse';

export interface Item {
  tipo: 'usuario' | 'agente' | 'acao' | 'erro';
  texto: string;
  ok?: boolean;
}

type Corpo =
  | { message: string }
  | { tool_results: { id: string; ok: boolean; content: unknown }[] };

class Falha extends Error {}

@Injectable({ providedIn: 'root' })
export class Conversa {
  private readonly tela = inject(ContextoDaTela);
  private id = crypto.randomUUID();
  private cancelar?: AbortController;

  readonly itens = signal<Item[]>([]);
  readonly ocupado = signal(false);

  async enviar(texto: string): Promise<void> {
    texto = texto.trim();
    if (!texto || this.ocupado()) return;
    this.incluir({ tipo: 'usuario', texto });
    this.ocupado.set(true);
    const { signal: sinal } = (this.cancelar = new AbortController());
    try {
      // Cada volta é uma ida ao agente. Ele responde com texto (fim) ou com
      // ações; as ações rodam aqui, na tela, e o resultado volta para ele.
      let corpo: Corpo | null = { message: texto };
      while (corpo) {
        const chamadas: Chamada[] | null = await this.chamarAgente(corpo, sinal);
        corpo = chamadas && { tool_results: await this.executar(chamadas, sinal) };
      }
    } catch (e) {
      if (!sinal.aborted) {
        const texto = e instanceof Falha ? e.message : 'A conexão com o agente caiu. Tente de novo.';
        this.incluir({ tipo: 'erro', texto });
      }
    } finally {
      if (this.cancelar?.signal === sinal) this.ocupado.set(false);
    }
  }

  parar(): void {
    this.cancelar?.abort();
    this.ocupado.set(false);
  }

  recomecar(): void {
    this.parar();
    this.id = crypto.randomUUID();
    this.itens.set([]);
  }

  private async chamarAgente(corpo: Corpo, sinal: AbortSignal): Promise<Chamada[] | null> {
    const retrato = await this.tela.retrato();
    sinal.throwIfAborted();
    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ thread_id: this.id, ...retrato, ...corpo }),
      signal: sinal,
    });
    if (!resp.ok || !resp.body) {
      const erro = await resp.json().catch(() => null);
      throw new Falha(erro?.erro ?? 'O agente está indisponível no momento.');
    }
    let falando = false;
    for await (const { nome, dados } of lerSSE(resp.body)) {
      sinal.throwIfAborted();
      switch (nome) {
        case 'token':
          if (falando) this.continuar(dados.text);
          else this.incluir({ tipo: 'agente', texto: dados.text });
          falando = true;
          break;
        case 'ui_calls':
          return dados.calls;
        case 'done':
          return null;
        case 'error':
          throw new Falha(dados.message);
      }
    }
    throw new Error('fluxo encerrado sem evento final');
  }

  private async executar(chamadas: Chamada[], sinal: AbortSignal) {
    const resultados = [];
    for (const c of chamadas) {
      sinal.throwIfAborted();
      const r = await this.tela.executar(c);
      sinal.throwIfAborted();
      this.incluir({ tipo: 'acao', texto: r.resumo, ok: r.ok });
      resultados.push({ id: c.id, ok: r.ok, content: r.content });
    }
    return resultados;
  }

  private incluir(item: Item): void {
    this.itens.update((l) => [...l, item]);
  }

  private continuar(texto: string): void {
    this.itens.update((l) => {
      const ultimo = l[l.length - 1];
      return [...l.slice(0, -1), { ...ultimo, texto: ultimo.texto + texto }];
    });
  }
}
