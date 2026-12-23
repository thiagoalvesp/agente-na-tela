import { Metrica } from './formato';

export interface Filtros {
  de: string;
  ate: string;
  regiao: string;
  categoria: string;
  metrica: Metrica;
  quebra: 'nenhuma' | 'regiao' | 'categoria';
}

export interface Serie {
  nome: string;
  valores: number[];
  total: number;
  variacao_pct: number | null;
}

export interface Vendas {
  filtros: Filtros;
  intervalo: [string, string];
  meses: string[];
  series: Serie[];
  resumo: {
    receita: number;
    pedidos: number;
    ticket_medio: number;
    variacao_pct: number | null;
    melhor_mes: { mes: string; valor: number };
    pior_mes: { mes: string; valor: number };
  };
}

export const REGIOES = ['Sudeste', 'Sul', 'Nordeste', 'Centro-Oeste', 'Norte'];
export const CATEGORIAS = ['Software', 'Serviços', 'Hardware'];
export const ROTULOS: Record<string, string> = {
  receita: 'Receita',
  pedidos: 'Pedidos',
  nenhuma: 'Sem quebra',
  regiao: 'Região',
  categoria: 'Categoria',
};
