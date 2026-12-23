export function normalizarTelefone(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const digitos = String(valor).replace(/\D/g, "").replace(/^0+/, "");
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    return digitos;
  }
  return null;
}

export function primeiroNome(nome: string | null | undefined): string {
  const limpo = String(nome ?? "")
    .toWellFormed()
    .trim();
  if (!limpo) return "Cliente";
  return limpo.split(/\s+/)[0];
}
