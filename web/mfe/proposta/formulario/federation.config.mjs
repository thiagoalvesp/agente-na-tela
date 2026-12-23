import { federacao } from '../../comum/federacao.mjs';

export default federacao({
  name: 'formulario',
  exposes: { './montar': './mfe/proposta/formulario/montar.ts' },
});
