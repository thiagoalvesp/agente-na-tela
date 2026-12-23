import { federacao } from '../comum/federacao.mjs';

export default federacao({
  name: 'painel',
  exposes: { './montar': './mfe/painel/montar.ts' },
});
