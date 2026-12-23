import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { Conversa } from './conversa';

@Component({
  selector: 'app-chat',
  template: `
    <header>
      <h2>Assistente</h2>
      @if (conversa.itens().length) {
        <button type="button" class="discreto" (click)="conversa.recomecar()">Nova conversa</button>
      }
    </header>

    <div class="itens" #lista role="log" aria-label="Conversa" tabindex="0">
      @for (item of conversa.itens(); track $index) {
        @switch (item.tipo) {
          @case ('acao') {
            <p class="acao" [class.falhou]="!item.ok">
              <span aria-hidden="true">{{ item.ok ? '✓' : '!' }}</span>
              <span>{{ item.texto }}</span>
            </p>
          }
          @case ('erro') {
            <p class="erro" role="alert">{{ item.texto }}</p>
          }
          @default {
            <p [class]="item.tipo">{{ item.texto }}</p>
          }
        }
      } @empty {
        <div class="vazio">
          <p>Peça em português. O assistente lê a tela ao lado e mexe nela por você.</p>
          @for (s of sugestoes; track s) {
            <button type="button" (click)="conversa.enviar(s)">{{ s }}</button>
          }
        </div>
      }
      @if (conversa.ocupado()) {
        <p class="pensando">Trabalhando…</p>
      }
    </div>

    <form (submit)="enviar($event)">
      <textarea
        #campo
        rows="2"
        maxlength="4000"
        aria-label="Mensagem para o assistente"
        placeholder="Ex.: compare as regiões no último semestre"
        [value]="texto()"
        (input)="texto.set(campo.value)"
        (keydown.enter)="enviar($event)"
      ></textarea>
      @if (conversa.ocupado()) {
        <button type="button" (click)="conversa.parar()">Parar</button>
      } @else {
        <button type="submit" class="principal" [disabled]="!texto().trim()">Enviar</button>
      }
    </form>
  `,
  styleUrl: './chat.css',
})
export class Chat {
  protected readonly conversa = inject(Conversa);
  protected readonly texto = signal('');
  protected readonly sugestoes = [
    'Qual região mais cresceu no período?',
    'Mostre só software no Nordeste nos últimos 6 meses',
    'Crie uma proposta de serviços para a Padaria Aurora, R$ 48 mil, com 10% de desconto',
  ];
  private readonly lista = viewChild.required<ElementRef<HTMLElement>>('lista');
  private readonly campo = viewChild.required<ElementRef<HTMLTextAreaElement>>('campo');

  constructor() {
    effect(() => {
      this.conversa.itens();
      this.conversa.ocupado();
      const el = this.lista().nativeElement;
      requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
    });
  }

  protected enviar(e: Event): void {
    const tecla = e as KeyboardEvent;
    if (tecla.shiftKey || tecla.isComposing) return;
    e.preventDefault();
    if (this.conversa.ocupado() || !this.texto().trim()) return;
    this.conversa.enviar(this.texto());
    this.texto.set('');
    // O binding não limpa o campo se digitar e enviar ocorrem no mesmo ciclo.
    this.campo().nativeElement.value = '';
  }
}
