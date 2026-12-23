import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Parte, publicar } from '../../mfe/comum/contrato';
import { hoje } from '../../mfe/proposta/formulario/formulario.store';
import { App } from './app';
import { routes } from './app.routes';
import { Conversa } from './chat/conversa';
import { ContextoDaTela } from './nucleo/contexto';
import { MfeParte } from './nucleo/mfe-parte';

/** Os MFEs de verdade, sem a federação: aqui ela só troca o endereço de onde eles vêm. */
const MFES: Record<string, () => Promise<{ montar: any }>> = {
  painel: () => import('../../mfe/painel/montar'),
  filtros: () => import('../../mfe/painel/filtros/montar'),
  grafico: () => import('../../mfe/painel/grafico/montar'),
  proposta: () => import('../../mfe/proposta/montar'),
  formulario: () => import('../../mfe/proposta/formulario/montar'),
  recentes: () => import('../../mfe/proposta/recentes/montar'),
};

const vendas = (filtros: Record<string, string>) => {
  const f = {
    de: '2026-01', ate: '2026-02', regiao: 'Todas', categoria: 'Todas', metrica: 'receita', quebra: 'nenhuma',
    ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)),
  };
  const v = f.regiao === 'Sul' ? 7 : 20;
  return {
    filtros: f,
    intervalo: ['2025-01', '2026-02'],
    meses: ['2026-01', '2026-02'],
    series: [{ nome: f.regiao === 'Todas' ? 'Total' : f.regiao, valores: [1, v], total: 1 + v, variacao_pct: 5 }],
    resumo: {
      receita: 1 + v, pedidos: 3, ticket_medio: 10, variacao_pct: 5,
      melhor_mes: { mes: '2026-02', valor: v }, pior_mes: { mes: '2026-01', valor: 1 },
    },
  };
};

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const sse = (...eventos: [string, object][]) =>
  new Response(eventos.map(([n, d]) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`).join(''));

let salvas: any[];
let falhaEmVendas: Response | null;
let agente: Response[];
let pedidos: { metodo: string; caminho: string; corpo: any }[];

beforeEach(() => {
  salvas = [];
  falhaEmVendas = null;
  agente = [];
  pedidos = [];
  MfeParte.carregar = (nome) => MFES[nome]();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('fetch', async (alvo: string | URL | Request, init?: RequestInit) => {
    const url = new URL(alvo instanceof Request ? alvo.url : alvo, 'http://t');
    const corpo = init?.body ? JSON.parse(init.body as string) : null;
    pedidos.push({ metodo: init?.method ?? 'GET', caminho: url.pathname, corpo });
    await new Promise((r) => setTimeout(r, 15)); // a API nunca responde na hora
    if (url.pathname === '/api/chat') return agente.shift()!;
    if (url.pathname === '/api/vendas') {
      return falhaEmVendas ?? json(vendas(Object.fromEntries(url.searchParams)));
    }
    if (init?.method === 'POST') {
      salvas.unshift({ id: `P-${salvas.length + 1}`, ...corpo });
      return json(salvas[0], 201);
    }
    return json(salvas);
  });
  TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Abre o shell inteiro numa tela, dentro da página, como no navegador. */
async function abrir(tela: string) {
  const fixture = TestBed.createComponent(App);
  document.body.append(fixture.nativeElement);
  TestBed.inject(ApplicationRef).attachView(fixture.componentRef.hostView);
  const contexto = TestBed.inject(ContextoDaTela);
  const r = await contexto.executar({ id: '0', name: 'abrir_tela', args: { tela } });
  return { contexto, r, pagina: fixture.nativeElement as HTMLElement };
}
const acao = (c: ContextoDaTela, name: string, args = {}) => c.executar({ id: '1', name, args });
const nomes = (r: { tools: { name: string }[] }) => r.tools.map((t) => t.name);
/** Acha uma parte em qualquer nível do retrato. */
const parte = (r: { screen: any }, id: string): any => {
  const procurar = (l: any[] = []): any => {
    for (const p of l) {
      const achada = p.id === id ? p : procurar(p.partes);
      if (achada) return achada;
    }
  };
  return procurar(r.screen.partes);
};

describe('contexto através dos MFEs', () => {
  it('chega ao agente com todos os níveis e com as ações dos sub-MFEs', async () => {
    const { contexto } = await abrir('painel');
    const r = await contexto.retrato();
    expect(r.screen).toMatchObject({
      partes: [
        {
          id: 'painel',
          estado: { resumo: { receita: 21 } },
          partes: [
            { id: 'filtros', estado: { regiao: 'Todas' } },
            { id: 'grafico', estado: { linhas: [{ nome: 'Total', valores: { '2026-02': 20 } }] } },
          ],
        },
      ],
    });
    expect(nomes(r)).toEqual(['abrir_tela', 'filtros__mudar']);
    expect(JSON.stringify(r)).not.toContain('carregando');
  });

  it('uma ação num sub-MFE aparece atualizada nos vizinhos já no próximo retrato', async () => {
    const { contexto, pagina } = await abrir('painel');
    const r = await acao(contexto, 'filtros__mudar', { regiao: 'Sul' });
    expect(r).toMatchObject({ ok: true, resumo: 'Filtros: região Sul' });
    const depois = await contexto.retrato();
    expect(parte(depois, 'filtros').estado.regiao).toBe('Sul');
    expect(parte(depois, 'painel').estado.resumo.receita).toBe(8);
    expect(parte(depois, 'grafico').estado.linhas).toMatchObject([{ nome: 'Sul', total: 8 }]);
    expect(pagina.querySelector('mfe-grafico .sub')!.textContent).toContain('região: Sul');
    expect(pagina.querySelector('mfe-filtros label.realce')!.textContent).toContain('Região');
  });

  it('o que o usuário muda à mão num sub-MFE também chega', async () => {
    const { contexto, pagina } = await abrir('painel');
    const regiao = pagina.querySelectorAll<HTMLSelectElement>('mfe-filtros select')[2];
    expect(regiao.value).not.toBe('Norte');
    regiao.value = 'Norte';
    regiao.dispatchEvent(new Event('change'));
    const r = await contexto.retrato(); // sem esperar: a API ainda nem respondeu
    expect(parte(r, 'filtros').estado.regiao).toBe('Norte');
    expect(parte(r, 'grafico').estado.linhas[0].nome).toBe('Norte');
  });

  it('salvar no formulário atualiza a lista, que é outro sub-MFE', async () => {
    const { contexto, pagina } = await abrir('proposta');
    expect(nomes(await contexto.retrato())).toEqual([
      'abrir_tela', 'formulario__preencher', 'formulario__limpar',
    ]);
    await acao(contexto, 'formulario__preencher', {
      cliente: 'Acme', email: 'a@acme.com', regiao: 'Sul', categoria: 'Serviços', valor: 100, entrega: hoje(),
    });
    const antes = await contexto.retrato();
    expect(parte(antes, 'formulario').estado).toMatchObject({ pronta_para_salvar: true, campos_faltando: [] });
    expect(pedidos.some((p) => p.metodo === 'POST')).toBe(false); // o agente não salva

    pagina.querySelector<HTMLButtonElement>('mfe-formulario button.principal')!.click();
    await vi.waitFor(() => expect(salvas).toHaveLength(1));
    await vi.waitFor(async () => {
      const depois = await contexto.retrato();
      expect(parte(depois, 'recentes').estado.propostas).toMatchObject([{ id: 'P-1', cliente: 'Acme' }]);
      expect(parte(depois, 'formulario').estado.campos.cliente).toBe('');
    });
  });

  it('trocar de tela troca o contexto, e o que estava preenchido volta', async () => {
    const { contexto } = await abrir('proposta');
    await acao(contexto, 'formulario__preencher', { cliente: 'Padaria Aurora' });
    await acao(contexto, 'abrir_tela', { tela: 'painel' });
    const painel = await contexto.retrato();
    expect(parte(painel, 'formulario')).toBeUndefined();
    expect(nomes(painel)).toEqual(['abrir_tela', 'filtros__mudar']);
    expect(await acao(contexto, 'formulario__limpar')).toMatchObject({ ok: false });

    await acao(contexto, 'abrir_tela', { tela: 'proposta' });
    expect(parte(await contexto.retrato(), 'formulario').estado.campos.cliente).toBe('Padaria Aurora');
  });
});

describe('contexto quando algo dá errado', () => {
  it('um sub-MFE fora do ar aparece com o motivo, e o resto continua', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    MfeParte.carregar = (nome) =>
      nome === 'grafico' ? Promise.reject(new Error('404')) : MFES[nome]();
    const { contexto, pagina } = await abrir('painel');
    const r = await contexto.retrato();
    expect(parte(r, 'grafico')).toEqual({
      id: 'grafico', titulo: 'grafico', erro: 'Esta parte da tela não carregou.',
    });
    expect(pagina.querySelector('[nome=grafico] [role=alert]')).toBeTruthy();
    expect(await acao(contexto, 'filtros__mudar', { regiao: 'Sul' })).toMatchObject({ ok: true });
  });

  it('avisa o agente quando a tela inteira não abre', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    MfeParte.carregar = () => Promise.reject(new Error('404'));
    expect((await abrir('painel')).r).toMatchObject({ ok: false, resumo: 'Não foi possível abrir Painel de vendas.' });
  });

  it('um MFE que esquece de se apresentar é denunciado, não omitido', async () => {
    const mudo = async () => ({ atualizar() {}, desmontar() {} });
    MfeParte.carregar = (nome) => (nome === 'grafico' ? Promise.resolve({ montar: mudo }) : MFES[nome]());
    const { contexto } = await abrir('painel');
    expect(parte(await contexto.retrato(), 'grafico').erro).toContain('não informou');
  });

  it('recusa da API volta como erro, e os filtros não mudam', async () => {
    const { contexto } = await abrir('painel');
    falhaEmVendas = json({ erro: 'há dados apenas de 2025-01' }, 400);
    expect(await acao(contexto, 'filtros__mudar', { de: '2020-01' })).toMatchObject({
      ok: false, content: { erro: 'há dados apenas de 2025-01' },
    });
    expect(parte(await contexto.retrato(), 'filtros').estado.de).toBe('2026-01');
  });

  it('valor fora da lista é recusado sem chamar a API', async () => {
    const { contexto } = await abrir('painel');
    const antes = pedidos.length;
    expect(await acao(contexto, 'filtros__mudar', { regiao: 'Marte' })).toMatchObject({ ok: false });
    expect(pedidos).toHaveLength(antes);
  });

  it('o formulário devolve o motivo de cada campo recusado', async () => {
    const { contexto } = await abrir('proposta');
    await acao(contexto, 'formulario__limpar');
    const r = await acao(contexto, 'formulario__preencher', {
      cliente: 'Acme', desconto: 45, valor: '10', entrega: '2020-01-01', cor: 'azul',
    });
    const texto = expect.any(String);
    expect(r).toMatchObject({
      ok: false,
      content: {
        preenchidos: ['cliente'],
        recusados: { desconto: texto, valor: texto, entrega: texto, cor: texto },
      },
    });
    expect(parte(await contexto.retrato(), 'formulario').estado.campos).toMatchObject({
      cliente: 'Acme', desconto: 0, valor: null, entrega: '',
    });
  });
});

describe('contrato, sem Angular', () => {
  /** Um MFE de outra equipe, feito só com o DOM. */
  const colocar = (mae: ParentNode, p: Partial<Parte>) => {
    const el = document.createElement('div');
    mae.append(el);
    publicar(el, { id: 'x', titulo: 'X', pronta: async () => {}, ...p });
    return el;
  };
  let raiz: HTMLElement;
  beforeEach(() => {
    TestBed.inject(ContextoDaTela);
    document.body.replaceChildren((raiz = document.createElement('div')));
  });

  it('acha a parte de cima mesmo através de shadow DOM e de vários níveis', async () => {
    const a = colocar(raiz, { id: 'a' });
    const b = colocar(a.attachShadow({ mode: 'open' }), { id: 'b' });
    colocar(b.appendChild(document.createElement('section')), { id: 'c', estado: () => 'fundo' });
    expect((await TestBed.inject(ContextoDaTela).retrato()).screen).toEqual({
      partes: [{ id: 'a', titulo: 'X', partes: [{ id: 'b', titulo: 'X', partes: [{ id: 'c', titulo: 'X', estado: 'fundo' }] }] }],
    });
  });

  it('ações com o mesmo nome não se misturam, e quem sai da página leva as suas', async () => {
    const chamadas: string[] = [];
    const com = (quem: string) => ({
      id: 'x',
      ferramentas: [{
        name: 'agir', description: '', parameters: {},
        executar: async () => (chamadas.push(quem), { ok: true, content: null, resumo: '' }),
      }],
    });
    const contexto = TestBed.inject(ContextoDaTela);
    const primeiro = colocar(raiz, com('primeiro'));
    colocar(raiz, com('segundo'));
    expect(nomes(await contexto.retrato())).toEqual(['abrir_tela', 'x__agir', 'x-2__agir']);
    primeiro.remove();
    expect(nomes(await contexto.retrato())).toEqual(['abrir_tela', 'x-2__agir']);
    await acao(contexto, 'x-2__agir');
    expect(chamadas).toEqual(['segundo']);
    expect(await acao(contexto, 'x__agir')).toMatchObject({ ok: false });
  });

  it('parte lenta ou com defeito não segura nem derruba as outras', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      colocar(raiz, { id: 'lenta', estado: () => 'velho', pronta: () => new Promise(() => {}) });
      colocar(raiz, { id: 'defeito', estado: () => { throw new Error('x'); }, pronta: () => Promise.reject(1) });
      colocar(raiz, { id: 'boa', estado: () => 1 });
      const p = TestBed.inject(ContextoDaTela).retrato();
      await vi.advanceTimersByTimeAsync(9000);
      expect((await p).screen.partes).toEqual([
        { id: 'lenta', titulo: 'X', estado: 'velho', carregando: true },
        { id: 'defeito', titulo: 'X', erro: 'Esta parte da tela não conseguiu informar o que mostra.' },
        { id: 'boa', titulo: 'X', estado: 1 },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('conversa através dos MFEs', () => {
  it('abre a tela, preenche num sub-MFE e devolve cada resultado com o contexto novo', async () => {
    const { pagina } = await abrir('painel');
    agente = [
      sse(['ui_calls', { calls: [{ id: '1', name: 'abrir_tela', args: { tela: 'proposta' } }] }]),
      sse(['ui_calls', { calls: [{ id: '2', name: 'formulario__preencher', args: { cliente: 'Acme' } }] }]),
      sse(['token', { text: 'Tudo ' }], ['token', { text: 'certo' }], ['done', {}]),
    ];
    const conversa = TestBed.inject(Conversa);
    await conversa.enviar('crie uma proposta para a Acme');

    const corpos = pedidos.filter((p) => p.caminho === '/api/chat').map((p) => p.corpo);
    expect(parte(corpos[0], 'grafico').estado.linhas).toHaveLength(1);
    expect(nomes(corpos[1])).toEqual(['abrir_tela', 'formulario__preencher', 'formulario__limpar']);
    expect(corpos[1].tool_results).toEqual([{ id: '1', ok: true, content: { tela_aberta: 'proposta' } }]);
    expect(parte(corpos[2], 'formulario').estado.campos.cliente).toBe('Acme');
    expect(pagina.querySelector<HTMLInputElement>('#cliente')!.value).toBe('Acme');
    expect(conversa.itens().map((i) => i.texto)).toEqual([
      'crie uma proposta para a Acme', 'Abriu Nova proposta', 'Preencheu cliente', 'Tudo certo',
    ]);
    expect(conversa.ocupado()).toBe(false);
  });
});
