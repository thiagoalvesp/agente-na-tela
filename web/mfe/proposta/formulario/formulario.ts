import { Component, inject, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ComAgente } from '../../comum/angular';
import { CATEGORIAS, REGIOES } from '../../comum/dominio';
import { Campo, FormularioStore, PRIORIDADES, hoje } from './formulario.store';

interface Definicao {
  nome: Campo;
  rotulo: string;
  tipo: 'text' | 'email' | 'number' | 'date' | 'lista' | 'longo';
  opcoes?: string[];
}

/** Sub-MFE da proposta. Guarda o rascunho, valida, salva e deixa o agente preencher. */
@Component({
  selector: 'mfe-formulario',
  imports: [ReactiveFormsModule],
  template: `
    <form class="cartao" [formGroup]="loja.form" (ngSubmit)="loja.salvar(entrada().aoSalvar)" novalidate>
      <div class="campos">
        @for (c of campos; track c.nome) {
          @let controle = loja.form.controls[c.nome];
          @let erro = controle.touched && controle.invalid;
          <div
            class="campo"
            [class.largo]="c.tipo === 'longo'"
            [class.realce]="loja.peloAgente().has(c.nome)"
            (input)="loja.editadoPeloUsuario(c.nome)"
          >
            <label [for]="c.nome">{{ c.rotulo }}</label>
            @switch (c.tipo) {
              @case ('lista') {
                <select [id]="c.nome" [formControlName]="c.nome" [attr.aria-invalid]="erro" [attr.aria-describedby]="c.nome + '-nota'">
                  <option value="" disabled>Escolha</option>
                  @for (o of c.opcoes; track o) {
                    <option [value]="o">{{ o }}</option>
                  }
                </select>
              }
              @case ('longo') {
                <textarea [id]="c.nome" [formControlName]="c.nome" rows="3" [attr.aria-invalid]="erro" [attr.aria-describedby]="c.nome + '-nota'"></textarea>
              }
              @case ('number') {
                <input type="number" min="0" step="any" [id]="c.nome" [formControlName]="c.nome" [attr.aria-invalid]="erro" [attr.aria-describedby]="c.nome + '-nota'" />
              }
              @default {
                <input [type]="c.tipo" [id]="c.nome" [formControlName]="c.nome" [attr.min]="c.tipo === 'date' ? hoje : null" [attr.aria-invalid]="erro" [attr.aria-describedby]="c.nome + '-nota'" />
              }
            }
            <small [id]="c.nome + '-nota'" [class.erro]="erro">
              @if (erro) {
                {{ controle.getError('msg') ?? 'Preencha este campo.' }}
              } @else if (loja.peloAgente().has(c.nome)) {
                Preenchido pelo assistente
              }
            </small>
          </div>
        }
      </div>
      <div class="rodape">
        <button type="submit" class="principal" [disabled]="loja.salvando()">Salvar proposta</button>
        <button type="button" (click)="loja.limpar()">Limpar</button>
        @if (loja.aviso(); as a) {
          <p [class.erro]="!a.ok" role="status">{{ a.texto }}</p>
        }
      </div>
    </form>
  `,
  styleUrl: './formulario.css',
})
export class Formulario implements ComAgente {
  readonly entrada = input.required<{ aoSalvar: () => void }>();
  protected readonly loja = inject(FormularioStore);
  protected readonly hoje = hoje();
  readonly agente = {
    titulo: 'Formulário da proposta',
    estado: () => this.loja.estado(),
    ferramentas: this.loja.ferramentas,
  };
  protected readonly campos: Definicao[] = [
    { nome: 'cliente', rotulo: 'Cliente', tipo: 'text' },
    { nome: 'email', rotulo: 'E-mail', tipo: 'email' },
    { nome: 'regiao', rotulo: 'Região', tipo: 'lista', opcoes: REGIOES },
    { nome: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: CATEGORIAS },
    { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'number' },
    { nome: 'desconto', rotulo: 'Desconto (%)', tipo: 'number' },
    { nome: 'entrega', rotulo: 'Entrega', tipo: 'date' },
    { nome: 'prioridade', rotulo: 'Prioridade', tipo: 'lista', opcoes: PRIORIDADES },
    { nome: 'observacoes', rotulo: 'Observações (opcional)', tipo: 'longo' },
  ];
}
