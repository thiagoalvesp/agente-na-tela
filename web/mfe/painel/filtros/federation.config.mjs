import { federacao } from '../../comum/federacao.mjs';

export default federacao({
  name: 'filtros',
  exposes: { './montar': './mfe/painel/filtros/montar.ts' },
});
