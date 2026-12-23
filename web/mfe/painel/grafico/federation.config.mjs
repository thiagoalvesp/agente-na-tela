import { federacao } from '../../comum/federacao.mjs';

export default federacao({
  name: 'grafico',
  exposes: { './montar': './mfe/painel/grafico/montar.ts' },
});
