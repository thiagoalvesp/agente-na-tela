export interface Evento {
  nome: string;
  dados: any;
}

/** Lê um fluxo text/event-stream vindo de fetch (EventSource não aceita POST). */
export async function* lerSSE(corpo: ReadableStream<Uint8Array>): AsyncGenerator<Evento> {
  const leitor = corpo.getReader();
  const texto = new TextDecoder();
  let resto = '';
  try {
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) return;
      resto += texto.decode(value, { stream: true });
      let fim: number;
      while ((fim = resto.indexOf('\n\n')) >= 0) {
        const bloco = resto.slice(0, fim);
        resto = resto.slice(fim + 2);
        const nome = /^event: (.*)$/m.exec(bloco)?.[1];
        const dados = /^data: (.*)$/m.exec(bloco)?.[1];
        if (nome && dados) yield { nome, dados: JSON.parse(dados) };
      }
    }
  } finally {
    await leitor.cancel().catch(() => undefined);
  }
}
