import { Montagem, Montar, publicar } from '../../../mfe/comum/contrato';

/**
 * <mfe-parte nome="grafico" [entrada]="dados">: lugar da tela ocupado por um microfrontend.
 *
 * É um elemento do navegador, registrado só pelo shell. Assim um MFE encaixa outro sem conhecer a
 * federação nem o endereço dele. A parte entra no contexto do agente antes de carregar: se ela
 * demorar, falhar ou não se apresentar, o agente fica sabendo, em vez de ela sumir em silêncio.
 */
export class MfeParte extends HTMLElement {
  static carregar: (nome: string) => Promise<{ montar: Montar }>;
  static readonly observedAttributes = ['nome'];

  private dados: unknown;
  private montagem?: Montagem;
  private vez = 0;

  get entrada(): unknown {
    return this.dados;
  }
  set entrada(dados: unknown) {
    this.dados = dados;
    this.montagem?.atualizar(dados);
  }

  connectedCallback(): void {
    this.iniciar();
  }
  attributeChangedCallback(): void {
    this.iniciar();
  }
  disconnectedCallback(): void {
    this.limpar();
  }

  private iniciar(): void {
    const nome = this.getAttribute('nome');
    if (!nome || !this.isConnected) return;
    this.limpar();
    const carga = this.montar(nome, this.vez);
    publicar(this, {
      id: nome,
      titulo: nome,
      erro: 'Esta parte da tela não informou o que mostra.',
      pronta: () => carga,
    });
  }

  private async montar(nome: string, vez: number): Promise<void> {
    try {
      const { montar } = await MfeParte.carregar(nome);
      if (vez !== this.vez) return;
      const montagem = await montar(this, this.dados);
      if (vez !== this.vez) return montagem.desmontar();
      this.montagem = montagem;
      montagem.atualizar(this.dados); // pode ter mudado durante a montagem
    } catch (e) {
      if (vez !== this.vez) return;
      console.error(`O microfrontend "${nome}" não carregou.`, e);
      const aviso = document.createElement('p');
      aviso.className = 'aviso';
      aviso.setAttribute('role', 'alert');
      aviso.textContent = 'Esta parte da tela não carregou. Recarregue a página para tentar de novo.';
      this.replaceChildren(aviso);
      publicar(this, {
        id: nome,
        titulo: nome,
        erro: 'Esta parte da tela não carregou.',
        pronta: () => Promise.resolve(),
      });
    }
  }

  private limpar(): void {
    this.vez++;
    this.montagem?.desmontar();
    this.montagem = undefined;
    this.replaceChildren();
  }
}

if (!customElements.get('mfe-parte')) customElements.define('mfe-parte', MfeParte);
