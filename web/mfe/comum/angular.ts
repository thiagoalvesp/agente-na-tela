import { provideHttpClient } from '@angular/common/http';
import { APP_ID, ApplicationRef, Type, createComponent } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { Montar, Parte, publicar } from './contrato';

/** Componente raiz de um MFE: diz ao agente o que mostra e o que sabe fazer. */
export interface ComAgente {
  readonly agente: Pick<Parte, 'titulo' | 'estado' | 'ferramentas'>;
}

/**
 * Transforma um componente Angular em um MFE. Cada MFE é uma aplicação Angular própria. Ela
 * continua viva quando o usuário troca de tela, e com ela os serviços `root`: filtros e rascunho
 * não se perdem.
 */
export function mfeAngular(id: string, componente: Type<ComAgente>): Montar {
  let app: Promise<ApplicationRef> | undefined;
  return async (el, entrada) => {
    app ??= createApplication({
      providers: [provideHttpClient(), { provide: APP_ID, useValue: `mfe-${id}` }],
    });
    const aplicacao = await app;
    const ref = createComponent(componente, { environmentInjector: aplicacao.injector });
    const atualizar = (e: unknown) => e !== undefined && ref.setInput('entrada', e);
    atualizar(entrada);
    el.append(ref.location.nativeElement);
    aplicacao.attachView(ref.hostView);
    publicar(el, { id, pronta: () => aplicacao.whenStable(), ...ref.instance.agente });
    return { atualizar, desmontar: () => ref.destroy() };
  };
}
