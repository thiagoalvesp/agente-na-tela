import { federacao } from '../comum/federacao.mjs';

export default federacao({
  name: 'proposta',
  exposes: { './montar': './mfe/proposta/montar.ts' },
});
