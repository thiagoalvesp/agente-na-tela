import { fromPackageJson, withNativeFederation } from '@angular-architects/native-federation/config';

/** O shell e os MFEs compartilham as mesmas dependências: o navegador baixa o Angular uma vez só. */
export const federacao = (opcoes) =>
  withNativeFederation({
    shared: fromPackageJson().patch(['@angular/*'], { includeSecondaries: { keepAll: true } }),
    skip: ['rxjs/ajax', 'rxjs/fetch', 'rxjs/testing', 'rxjs/webSocket'],
    features: { denseChunking: true, denseExternals: true },
    ...opcoes,
  });
