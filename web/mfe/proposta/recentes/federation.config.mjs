import { federacao } from '../../comum/federacao.mjs';

export default federacao({
  name: 'recentes',
  exposes: { './montar': './mfe/proposta/recentes/montar.ts' },
});
