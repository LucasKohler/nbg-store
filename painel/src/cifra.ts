const paraBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Código fixo para cada texto, sem volta e impossível de testar por tentativa sem o segredo. `uso` separa um código do outro. */
export async function codificador(segredo: string, uso: string): Promise<(texto: string) => Promise<string>> {
  const resumo = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uso}:${segredo}`));
  const chave = await crypto.subtle.importKey("raw", resumo, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (texto) => paraBase64(new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(texto))));
}
