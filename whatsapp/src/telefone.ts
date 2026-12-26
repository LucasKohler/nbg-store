export function normalizarTelefone(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const digitos = String(valor).replace(/\D/g, "").replace(/^0+/, "");
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    return digitos;
  }
  return null;
}

export function telefoneCanonico(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const base = normalizarTelefone(valor) ?? String(valor).replace(/\D/g, "");
  if (!base) return null;
  if (base.length === 12 && base.startsWith("55")) {
    return `${base.slice(0, 4)}9${base.slice(4)}`;
  }
  return base;
}

export function variantesTelefone(valor: string | null | undefined): string[] {
  const original = String(valor ?? "").trim();
  if (!original) return [];
  const conjunto = new Set<string>([original]);
  const digitos = original.replace(/\D/g, "");
  if (digitos) conjunto.add(digitos);
  const normalizado = normalizarTelefone(original);
  if (normalizado) {
    conjunto.add(normalizado);
    if (normalizado.length === 12 && normalizado.startsWith("55")) {
      conjunto.add(`${normalizado.slice(0, 4)}9${normalizado.slice(4)}`);
    }
    if (
      normalizado.length === 13 &&
      normalizado.startsWith("55") &&
      normalizado[4] === "9"
    ) {
      conjunto.add(`${normalizado.slice(0, 4)}${normalizado.slice(5)}`);
    }
  }
  return [...conjunto].filter((item) => item.length > 0);
}

export function telefonesEquivalentes(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const canonicoA = telefoneCanonico(a);
  const canonicoB = telefoneCanonico(b);
  if (canonicoA && canonicoB) return canonicoA === canonicoB;
  return String(a ?? "").trim() === String(b ?? "").trim();
}

export function primeiroNome(nome: string | null | undefined): string {
  const limpo = String(nome ?? "")
    .toWellFormed()
    .trim();
  if (!limpo) return "Cliente";
  return limpo.split(/\s+/)[0];
}
