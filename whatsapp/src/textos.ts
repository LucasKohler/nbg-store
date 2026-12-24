export function formatarValor(valor: string | number | null | undefined): string {
  const numero = typeof valor === "number" ? valor : Number(String(valor ?? "0"));
  const seguro = Number.isFinite(numero) ? numero : 0;
  const fixo = Math.abs(seguro).toFixed(2);
  const [inteiro, centavos] = fixo.split(".");
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const sinal = seguro < 0 ? "-" : "";
  return `${sinal}R$ ${comMilhar},${centavos}`;
}

export function mensagemRastreio(
  nome: string,
  numero: string,
  codigo: string,
  link: string | null | undefined,
): string {
  const inicio = `Oi, ${nome}! Seu pedido ${numero} da NBG Store foi postado. Código: ${codigo}.`;
  const url = link ? link.trim() : "";
  if (url) return `${inicio} Acompanhe aqui: ${url}. Qualquer dúvida, é só chamar!`;
  return `${inicio} Qualquer dúvida, é só chamar!`;
}

export function mensagemMotoboy(nome: string, numero: string): string {
  return `Oi, ${nome}! Seu pedido ${numero} da NBG Store saiu com o entregador e chega ainda hoje. Tem alguém para receber?`;
}

export function mensagemRetirada(
  nome: string,
  numero: string,
  instrucoes: string,
): string {
  const base = `Oi, ${nome}! Seu pedido ${numero} da NBG Store está pronto para retirada em Nova Iguaçu.`;
  const texto = instrucoes.trim();
  return texto ? `${base} ${texto}` : base;
}

export function mensagemPix(nome: string, numero: string, valor: string): string {
  return `Oi, ${nome}! Vi que o Pix do pedido ${numero}, de ${valor}, ainda está em aberto. Ficou com alguma dúvida ou quer ajuda para concluir?`;
}

export function mensagemAlerta(numero: string): string {
  return `Pedido #${numero} pago há mais de 7 dias e ainda sem despacho.`;
}

export function dividirTexto(texto: string, limite = 4096): string[] {
  const partes: string[] = [];
  let atual = "";
  for (const caractere of String(texto ?? "").toWellFormed()) {
    if (atual.length + caractere.length > limite && atual) {
      partes.push(atual);
      atual = "";
    }
    atual += caractere;
  }
  if (atual || partes.length === 0) partes.push(atual);
  return partes;
}
