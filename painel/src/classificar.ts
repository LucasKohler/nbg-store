export const TIPOS = ["tradicional", "samurai", "oversized", "moletom", "short", "outro"] as const;

/** Tipo pelo nome e pelo endereço do produto. Null = precisa de ajuste à mão. */
export function tipoDaPeca(nome: string, endereco = ""): (typeof TIPOS)[number] | null {
  if (/^moletom\b/i.test(nome)) return "moletom";
  if (/^shorts?\b/i.test(nome)) return "short";
  if (/over\s*-?size/i.test(`${nome} ${endereco}`)) return "oversized";
  if (/^camis\w*\s*-?\s*samurai\b/i.test(nome)) return "samurai";
  return /^camis/i.test(nome) ? "tradicional" : null;
}

export function serieDaPeca(nome: string): string | null {
  const corte = nome.lastIndexOf(" - ");
  return corte < 0 ? null : nome.slice(corte + 3).trim() || null;
}
