import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { MfeParte } from './app/nucleo/mfe-parte';

export function iniciar(carregar: typeof MfeParte.carregar) {
  MfeParte.carregar = carregar;
  return bootstrapApplication(App, appConfig);
}
