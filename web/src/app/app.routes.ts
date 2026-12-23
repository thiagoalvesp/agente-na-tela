import { CUSTOM_ELEMENTS_SCHEMA, Component, inject } from '@angular/core';
import { ActivatedRoute, Routes } from '@angular/router';
import { TELAS } from './nucleo/contexto';
import './nucleo/mfe-parte';

/** Página do shell: só abre espaço para o MFE da rota. */
@Component({
  selector: 'app-pagina',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<mfe-parte [attr.nome]="mfe"></mfe-parte>`,
})
export class Pagina {
  protected readonly mfe = inject(ActivatedRoute).snapshot.url[0].path;
}

export const routes: Routes = [
  ...TELAS.map((t) => ({ path: t.id, title: t.titulo, component: Pagina })),
  { path: '**', redirectTo: 'painel' },
];
