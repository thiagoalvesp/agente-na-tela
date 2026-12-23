const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export type Metrica = 'receita' | 'pedidos';

export const valor = (v: number, m: Metrica) => (m === 'receita' ? reais : inteiro).format(v);
export const curto = (v: number) => compacto.format(v);
export const dinheiroCurto = (v: number) => 'R$ ' + compacto.format(v);
export const percentual = (v: number) => pct.format(v) + '%';
/** "2026-03" vira "mar/26". */
export const mes = (m: string) => `${MESES[+m.slice(5) - 1]}/${m.slice(2, 4)}`;
/** "2026-03-09" vira "09/03/2026". */
export const dia = (d: string) => d.split('-').reverse().join('/');
