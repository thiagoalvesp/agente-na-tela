import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Resposta, falha } from '../../comum/contrato';
import { CATEGORIAS, REGIOES } from '../../comum/dominio';

export const PRIORIDADES = ['baixa', 'normal', 'alta'];

/** Data local em AAAA-MM-DD (toISOString usaria UTC e erraria o dia à noite). */
export const hoje = () => new Date().toLocaleDateString('sv-SE');

/** Regra com mensagem. Campo vazio fica por conta de `required`. */
const regra =
  (msg: string, ok: (v: any) => boolean) =>
  (c: AbstractControl): ValidationErrors | null =>
    c.value === '' || c.value === null || ok(c.value) ? null : { msg };

const dataValida = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00Z').toJSON()?.slice(0, 10) === v;

const obrigatorio = Validators.required;

const novoFormulario = () =>
  new FormGroup({
    cliente: new FormControl('', {
      nonNullable: true,
      validators: [obrigatorio, regra('Use de 2 a 120 caracteres.', (v) => v.trim().length >= 2 && v.length <= 120)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [obrigatorio, regra('Informe um e-mail válido.', (v) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v))],
    }),
    regiao: new FormControl('', {
      nonNullable: true,
      validators: [obrigatorio, regra('Escolha uma região da lista.', (v) => REGIOES.includes(v))],
    }),
    categoria: new FormControl('', {
      nonNullable: true,
      validators: [obrigatorio, regra('Escolha uma categoria da lista.', (v) => CATEGORIAS.includes(v))],
    }),
    valor: new FormControl<number | null>(null, [
      obrigatorio,
      regra('O valor deve ser maior que zero e até R$ 10 milhões.', (v) => v > 0 && v <= 10_000_000),
    ]),
    desconto: new FormControl<number | null>(0, {
      nonNullable: true,
      validators: [obrigatorio, regra('O desconto vai de 0% a 30%.', (v) => v >= 0 && v <= 30)],
    }),
    entrega: new FormControl('', {
      nonNullable: true,
      validators: [obrigatorio, regra('Escolha uma data a partir de hoje.', (v) => dataValida(v) && v >= hoje())],
    }),
    prioridade: new FormControl('normal', {
      nonNullable: true,
      validators: [obrigatorio, regra('Escolha baixa, normal ou alta.', (v) => PRIORIDADES.includes(v))],
    }),
    observacoes: new FormControl('', {
      nonNullable: true,
      validators: [regra('Use no máximo 500 caracteres.', (v) => v.length <= 500)],
    }),
  });

export type Campo = keyof ReturnType<typeof novoFormulario>['controls'];

const NOMES: Record<Campo, string> = {
  cliente: 'cliente',
  email: 'e-mail',
  regiao: 'região',
  categoria: 'categoria',
  valor: 'valor',
  desconto: 'desconto',
  entrega: 'entrega',
  prioridade: 'prioridade',
  observacoes: 'observações',
};

/** Rascunho da proposta. Vive fora do componente para sobreviver à troca de tela. */
@Injectable({ providedIn: 'root' })
export class FormularioStore {
  private readonly http = inject(HttpClient);

  readonly form = novoFormulario();
  readonly salvando = signal(false);
  readonly aviso = signal<{ ok: boolean; texto: string } | null>(null);
  /** Campos preenchidos pelo agente que o usuário ainda não editou. */
  readonly peloAgente = signal<ReadonlySet<string>>(new Set());

  readonly ferramentas = [
    {
      name: 'preencher',
      description:
        'Preenche campos do formulário de proposta. Envie somente os campos informados pelo usuário; ' +
        'os outros ficam como estão. Valores inválidos são recusados com o motivo. Não salva a proposta.',
      parameters: {
        type: 'object',
        properties: {
          cliente: { type: 'string' },
          email: { type: 'string', description: 'E-mail do cliente' },
          regiao: { type: 'string', enum: REGIOES },
          categoria: { type: 'string', enum: CATEGORIAS },
          valor: { type: 'number', description: 'Valor em reais, sem o desconto' },
          desconto: { type: 'number', description: 'Percentual, de 0 a 30' },
          entrega: { type: 'string', description: 'Data de entrega, AAAA-MM-DD' },
          prioridade: { type: 'string', enum: PRIORIDADES },
          observacoes: { type: 'string' },
        },
        additionalProperties: false,
      },
      executar: async (args: Record<string, unknown>) => this.preencher(args),
    },
    {
      name: 'limpar',
      description: 'Apaga tudo o que está no formulário. Use só quando o usuário pedir.',
      parameters: { type: 'object', properties: {} },
      executar: async (): Promise<Resposta> => {
        this.limpar();
        return { ok: true, content: { limpo: true }, resumo: 'Limpou o formulário' };
      },
    },
  ];

  estado() {
    const controles = Object.entries(this.form.controls) as [Campo, AbstractControl][];
    return {
      campos: this.form.getRawValue(),
      campos_faltando: controles.filter(([, c]) => c.hasError('required')).map(([n]) => n),
      campos_com_erro: Object.fromEntries(
        controles.filter(([, c]) => c.hasError('msg')).map(([n, c]) => [n, c.getError('msg')]),
      ),
      pronta_para_salvar: this.form.valid,
    };
  }

  async salvar(aoSalvar: () => void): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.salvando()) return;
    this.salvando.set(true);
    this.aviso.set(null);
    try {
      const p = await firstValueFrom(
        this.http.post<{ id: string; cliente: string }>('/api/propostas', this.form.getRawValue()),
      );
      this.limpar();
      this.aviso.set({ ok: true, texto: `Proposta ${p.id} salva para ${p.cliente}.` });
      aoSalvar();
    } catch (e) {
      const erro = e instanceof HttpErrorResponse ? e.error : null;
      for (const [campo, msg] of Object.entries(erro?.campos ?? {})) {
        this.form.get(campo)?.setErrors({ msg });
      }
      this.aviso.set({ ok: false, texto: erro?.erro ?? 'Não foi possível salvar. Tente de novo.' });
    } finally {
      this.salvando.set(false);
    }
  }

  editadoPeloUsuario(campo: string): void {
    this.aviso.set(null);
    this.peloAgente.update((s) => new Set([...s].filter((c) => c !== campo)));
  }

  limpar(): void {
    this.form.reset();
    this.peloAgente.set(new Set());
    this.aviso.set(null);
  }

  private preencher(args: Record<string, unknown>): Resposta {
    const feitos: Campo[] = [];
    const recusados: Record<string, string> = {};
    for (const [nome, v] of Object.entries(args)) {
      if (!(nome in NOMES)) {
        recusados[nome] = 'Este campo não existe.';
        continue;
      }
      const numerico = nome === 'valor' || nome === 'desconto';
      if (typeof v !== (numerico ? 'number' : 'string')) {
        recusados[nome] = numerico ? 'Envie um número.' : 'Envie um texto.';
        continue;
      }
      // O próprio validador do campo decide; valor recusado não fica na tela.
      const c: AbstractControl = this.form.controls[nome as Campo];
      const anterior = c.value;
      c.setValue(v);
      if (c.invalid) {
        recusados[nome] = c.getError('msg') ?? 'Campo obrigatório.';
        c.setValue(anterior);
        continue;
      }
      feitos.push(nome as Campo);
    }
    if (feitos.length) {
      this.aviso.set(null);
      this.peloAgente.update((s) => new Set([...s, ...feitos]));
    }
    const erros = Object.entries(recusados).map(([c, m]) => `${NOMES[c as Campo] ?? c}: ${m}`);
    if (!feitos.length && !erros.length) return falha('Nenhum campo informado.');
    return {
      ok: !erros.length,
      content: { preenchidos: feitos, recusados },
      resumo: [feitos.length ? 'Preencheu ' + feitos.map((c) => NOMES[c]).join(', ') : '', ...erros]
        .filter(Boolean)
        .join('. '),
    };
  }
}
