const paraBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const deBase64 = (texto: string) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

async function chaveDe(segredo: string): Promise<CryptoKey> {
  const resumo = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(segredo));
  return crypto.subtle.importKey("raw", resumo, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function cifrar(segredo: string, texto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chaveDe(segredo), new TextEncoder().encode(texto));
  return `${paraBase64(iv)}.${paraBase64(new Uint8Array(cifrado))}`;
}

export async function decifrar(segredo: string, guardado: string): Promise<string> {
  const [iv, cifrado] = guardado.split(".").map(deBase64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await chaveDe(segredo), cifrado));
}
