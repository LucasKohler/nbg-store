// Painel local com dados inventados, sem internet e sem conta: `node painel/previa.ts` abre em http://localhost:8790
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { executarCiclo } from "./src/fila.ts";
import { historico, pedidos } from "./src/fontes/nuvemshop.ts";
import { atender } from "./src/index.ts";
import { gravarLeituras } from "./src/medidas.ts";
import type { Teste } from "./test/apoio.ts";
import { assinar, cadastrarCustos, envio, pedidoLoja, preparar, produtoPedido, redeDaLoja } from "./test/apoio.ts";

const TIPOS: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", png: "image/png", webmanifest: "application/manifest+json" };
const PASTA = new URL("publico/", import.meta.url);

async function arquivo(req: Request): Promise<Response> {
  const caminho = new URL(req.url).pathname.slice(1) || "index.html";
  if (!/^[\w/-]+\.(html|js|css|png|webmanifest)$/.test(caminho)) return new Response("Não encontrado.", { status: 404 });
  try {
    return new Response(await readFile(new URL(caminho, PASTA)), { headers: { "content-type": TIPOS[caminho.split(".").pop()!] } });
  } catch {
    return new Response("Não encontrado.", { status: 404 });
  }
}

export async function semear(t: Teste): Promise<void> {
  cadastrarCustos(t.banco);
  const oversized = produtoPedido({ id: 502, product_id: 22, name_without_variants: "Oversized Scorpion - Mortal Kombat", price: "124.90" });
  const caneca = produtoPedido({ id: 503, product_id: 33, name_without_variants: "Caneca <img src=x onerror=alert(1)>", price: "39.90" });
  const lista = [
    { products: [oversized], total: "124.90", payment_details: { method: "credit_card", installments: 1 } },
    { total: "109.90", fulfillment_orders: [envio(20, 18, { status: "DISPATCHED" })] },
    { products: [produtoPedido(), oversized], total: "214.80", payment_details: { method: "credit_card", installments: 3 } },
    { fulfillment_orders: [envio(0, null)] },
    { payment_status: "refunded", fulfillment_orders: [envio(0, 18, { status: "DELIVERED" })] },
    { products: [caneca], total: "39.90" },
    { status: "cancelled" },
    { paid_at: "2026-11-05T13:00:00+0000", products: [oversized], total: "124.90" },
    { paid_at: "2026-11-12T22:00:00+0000" },
  ];
  // De quem, de onde e com que cupom. Quem comprou em 18/12 volta em 20/12
  const cupom = { coupon: [{ id: 1, code: "GEEK10" }], discount_coupon: "10.00" };
  const origens = [
    { contact_email: "a@exemplo.com", billing_province: "Paraná", ...cupom }, { contact_email: "b@exemplo.com", billing_province: "São Paulo" },
    { contact_email: "a@exemplo.com", billing_province: "Paraná", ...cupom }, { billing_province: "Paraná" }, { contact_email: "c@exemplo.com", billing_province: "Bahia" },
  ];
  t.rede = redeDaLoja(lista.map((p, i) => pedidoLoja({ id: i + 1, number: 1041 + i, paid_at: `2026-12-${20 - i}T13:00:00+0000`, ...origens[i], ...p })));
  await pedidos.executar(t.ctx, null);
  await executarCiclo(t.ctx, [historico]);

  t.banco.db.exec(`
    insert into gastos_fixos (nome, valor, vale_desde, criado_por, criado_em) values ('Plano da loja', 3100, '2026-11', 'teste', '2026-11-01T12:00:00Z'), ('Aplicativos', 1550, '2026-12', 'teste', '2026-12-01T12:00:00Z');
    insert into anuncios (plataforma, de, ate, valor, criado_por, criado_em) values ('meta', '2026-12-01', '2026-12-20', 2000, 'teste', '2026-12-20T12:00:00Z')`);

  t.banco.db.exec(`update pecas set foto = 'https://acdn-us.mitiendanube.com/exemplo-240-0.webp' where id = '22'`);

  // A leitura da loja em dia, para os meses passados poderem fechar
  t.banco.db.exec(`insert into tarefas (fonte, cursor, proxima_em, ultima_ok) values ('nuvemshop-pedidos', '{"desde":"${t.agora.toISOString()}","pagina":1,"inicio":null}', '9999', '${t.agora.toISOString()}')`);

  const hoje = t.agora;
  for (let dia = 9; dia >= 0; dia--) {
    t.agora = new Date(hoje.getTime() - dia * 86_400_000);
    await gravarLeituras(t.ctx, [
      { id: "youtube:a", rede: "youtube", publicadoEm: "2026-12-01T12:00:00Z", titulo: "Como nasce uma estampa", link: "https://www.youtube.com/watch?v=a", metricas: { views: 5200 - dia * dia * 40, curtidas: 210 - dia * 4 } },
      { id: "instagram:b", rede: "instagram", publicadoEm: "2026-12-08T12:00:00Z", titulo: "Prensa ao vivo", link: "https://www.instagram.com/p/b/", metricas: { views: 1800 - dia * 95, alcance: 1500 - dia * 80, salvos: 12, compartilhamentos: 4, views_com_anuncio: 21000 - dia * 900, alcance_com_anuncio: 16000 - dia * 700 } },
    ]);
  }
}

export async function abrirPrevia(porta: number, comDados = true) {
  const teste = preparar();
  if (comDados) await semear(teste);
  const servidor = createServer(async (pedido, resposta) => {
    const partes: Uint8Array[] = [];
    for await (const parte of pedido) partes.push(parte);
    const headers = new Headers({ "cf-access-jwt-assertion": await assinar(teste.agora) });
    if (pedido.headers.origin) headers.set("origin", pedido.headers.origin);
    const req = new Request(`http://${pedido.headers.host}${pedido.url}`, { method: pedido.method, headers, body: partes.length ? Buffer.concat(partes) : undefined });
    const r = await atender(req, teste.ctx, { fetch: arquivo });
    resposta.writeHead(r.status, Object.fromEntries(r.headers));
    resposta.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>((ok) => servidor.listen(porta, "localhost", ok));
  const { port } = servidor.address() as { port: number };
  return { teste, endereco: `http://localhost:${port}`, fechar: () => servidor.close() };
}

if (import.meta.main) console.log((await abrirPrevia(Number(process.env.PORT ?? 8790), !process.argv.includes("--vazio"))).endereco);
