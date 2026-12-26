import type { Banco } from "./tipos.ts";

export async function lerEstado(banco: Banco, nome: string): Promise<string | null> {
  const linha = await banco
    .prepare("SELECT valor FROM estado WHERE nome = ?")
    .bind(nome)
    .first<{ valor: string }>();
  return linha ? linha.valor : null;
}

export async function gravarEstado(
  banco: Banco,
  nome: string,
  valor: string,
): Promise<void> {
  await banco
    .prepare(
      "INSERT INTO estado (nome, valor) VALUES (?, ?) ON CONFLICT(nome) DO UPDATE SET valor = excluded.valor",
    )
    .bind(nome, valor)
    .run();
}

export async function reservarRecebida(
  banco: Banco,
  chave: string,
  quando: string,
): Promise<boolean> {
  const resultado = await banco
    .prepare(
      "INSERT INTO recebidas (wamid, recebida_em) VALUES (?, ?) ON CONFLICT(wamid) DO NOTHING",
    )
    .bind(chave, quando)
    .run();
  return (resultado.meta?.changes ?? 0) === 1;
}
