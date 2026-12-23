import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Chat } from './chat/chat';
import { ContextoDaTela, TELAS } from './nucleo/contexto';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Chat],
  template: `
    <div class="tela">
      <nav aria-label="Telas">
        @for (t of telas; track t.id) {
          <a [routerLink]="'/' + t.id" routerLinkActive="ativa" ariaCurrentWhenActive="page">{{ t.titulo }}</a>
        }
      </nav>
      <main><router-outlet /></main>
    </div>
    <app-chat role="complementary" aria-label="Assistente" />
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly telas = TELAS;

  constructor() {
    inject(ContextoDaTela); // precisa estar ouvindo antes de o primeiro MFE se apresentar
  }
}
