import { CUSTOM_ELEMENTS_SCHEMA, Component, signal } from '@angular/core';
import { ComAgente } from '../comum/angular';

/** MFE da proposta: junta dois sub-MFEs. Quando o formulário salva, a lista é recarregada. */
@Component({
  selector: 'mfe-proposta',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <mfe-parte nome="formulario" [entrada]="paraFormulario"></mfe-parte>
    <mfe-parte nome="recentes" [entrada]="salvas()"></mfe-parte>
  `,
  styles: `:host { display: grid; gap: 20px; }`,
})
export class Proposta implements ComAgente {
  protected readonly salvas = signal(0);
  protected readonly paraFormulario = { aoSalvar: () => this.salvas.update((n) => n + 1) };
  readonly agente = { titulo: 'Nova proposta' };
}
