import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { escalaRedonda } from '../../mfe/painel/grafico/grafico';
import { Chat } from './chat/chat';
import { Conversa } from './chat/conversa';
import { lerSSE } from './chat/sse';

const sse = (...eventos: [string, object][]) =>
  new Response(eventos.map(([n, d]) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`).join(''));

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
});
afterEach(() => vi.unstubAllGlobals());

describe('conversa', () => {
  it('limpa o campo mesmo quando digitar e enviar caem no mesmo ciclo', async () => {
    vi.stubGlobal('fetch', async () => sse(['done', {}]));
    const f = TestBed.createComponent(Chat);
    await f.whenStable();
    const campo: HTMLTextAreaElement = f.nativeElement.querySelector('textarea');
    campo.value = 'oi';
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await f.whenStable();
    expect(campo.value).toBe('');
    expect(TestBed.inject(Conversa).itens()[0].texto).toBe('oi');
  });

  it('avisa quando o fluxo cai no meio', async () => {
    vi.stubGlobal('fetch', async () => sse(['token', { text: 'oi' }]));
    const conversa = TestBed.inject(Conversa);
    await conversa.enviar('x');
    expect(conversa.itens().at(-1)!.tipo).toBe('erro');
  });
});

describe('utilitários', () => {
  it('lê eventos SSE partidos no meio, inclusive dentro de um acento', async () => {
    const bytes = new TextEncoder().encode(
      'event: token\ndata: {"text":"região"}\n\nevent: done\ndata: {}\n\n',
    );
    const fluxo = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    const lidos = [];
    for await (const e of lerSSE(fluxo)) lidos.push(e);
    expect(lidos).toEqual([
      { nome: 'token', dados: { text: 'região' } },
      { nome: 'done', dados: {} },
    ]);
  });

  it('gera escala redonda que cobre o máximo', () => {
    expect(escalaRedonda(93)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(escalaRedonda(1_000_000).at(-1)).toBe(1_000_000);
  });
});
