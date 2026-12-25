// Foto das peças e posts ligados a peças.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos, produtos } from "../src/fontes/nuvemshop.ts";
import { gravarLeituras } from "../src/medidas.ts";
import type { Teste } from "./apoio.ts";
import { EMAIL, ateOFim, cadastrarCustos, pedidoLoja, preparar, produtoPedido, redeDaLoja } from "./apoio.ts";

const FOTO = "https://acdn-us.mitiendanube.com/stores/1/products/goku-1024-1024.webp";
const PEQUENA = "https://acdn-us.mitiendanube.com/stores/1/products/goku-240-0.webp";
const produto = (id: number, nome: string, ...fotos: string[]) => ({ id, name: { pt: nome }, handle: { pt: `peca-${id}` }, images: fotos.map((src, i) => ({ id: i, src, position: i + 1 })) });
const CATALOGO = [produto(11, "Camiseta Goku - Dragon Ball", FOTO), produto(22, "Oversized Scorpion - Mortal Kombat"), produto(33, "Camiseta Samurai Vegeta - Dragon Ball")];

async function catalogo(t: Teste, lista: any[] = CATALOGO) {
  t.rede = () => ({ corpo: lista });
  await ateOFim(t, produtos);
}
/** Unidades da peça 11 vendidas em cada dia. */
async function vender(t: Teste, dias: Record<string, number>) {
  cadastrarCustos(t.banco);
  t.rede = redeDaLoja(Object.entries(dias).map(([dia, n], i) => pedidoLoja({ id: i + 1, paid_at: `${dia}T15:00:00Z`, total: String(89.9 * n), products: [produtoPedido({ quantity: String(n) })] })));
  await pedidos.executar(t.ctx, null);
}
const publicar = (t: Teste, id: string, publicadoEm: string | null, titulo = "Um post", views = 100) =>
  gravarLeituras(t.ctx, [{ id, rede: "instagram", publicadoEm, titulo, link: "https://www.instagram.com/p/a/", metricas: { views } }]);
const ligar = (t: Teste, post: unknown, pecas: unknown) => t.pedir("/api/conteudo/post/pecas", { corpo: { post, pecas } });
const abrir = async (t: Teste, id = "instagram:a") => (await t.pedir(`/api/conteudo/post?id=${id}`)).dados;

test("a primeira foto do produto aparece na lista e na página da peça, em tamanho pequeno", async () => {
  const t = preparar();
  await vender(t, { "2026-12-10": 1 });
  await catalogo(t, [{ ...CATALOGO[0], images: [{ src: "https://acdn-us.mitiendanube.com/outra-1024-1024.webp", position: 2 }, { src: FOTO, position: 1 }] }, ...CATALOGO.slice(1)]);
  assert.match(t.fora().at(-1)!.url.searchParams.get("fields")!, /images/);
  const { pecas, paradas } = (await t.pedir("/api/produtos?de=2026-12-01&ate=2026-12-20")).dados;
  assert.equal(pecas[0].foto, PEQUENA);
  assert.deepEqual(paradas.pecas.map((p: any) => p.foto), [null, null]);
  assert.equal((await t.pedir("/api/peca?id=11")).dados.foto, PEQUENA);
});

test("foto trocada ou apagada na loja muda aqui também", async () => {
  const t = preparar();
  await catalogo(t);
  await catalogo(t, [produto(11, "Camiseta Goku - Dragon Ball")]);
  assert.equal(t.banco.um("select foto from pecas where id = '11'").foto, null);
});

test("endereço de foto fora da Nuvemshop é ignorado, e a proteção da página só libera o dela", async () => {
  const t = preparar();
  const ruins = ["https://exemplo.com/a.jpg", "https://mitiendanube.com.exemplo.com/a.jpg", "javascript:alert(1)", "https://xmitiendanube.com/a.jpg", "nada"];
  await catalogo(t, [...ruins.map((src, i) => produto(i + 1, `Camiseta ${i}`, src)), produto(9, "Camiseta 9", "http://acdn-us.mitiendanube.com/b.png")]);
  assert.deepEqual(t.banco.todos("select foto from pecas order by id").map((p) => p.foto), [null, null, null, null, null, "https://acdn-us.mitiendanube.com/b.png"]);
  const imagens = /img-src ([^;]+)/.exec((await t.pedir("/api/leitura")).cabecalhos.get("content-security-policy")!)![1];
  assert.equal(imagens, "'self' data: https://*.mitiendanube.com");
});

test("o título sugere a peça pelo personagem, mas não liga sozinho", async () => {
  const t = preparar();
  await catalogo(t);
  await publicar(t, "instagram:a", "2026-12-10T15:00:00Z", "Novo GOKÚ e o Vegeta, sem o Scorpions");
  const post = await abrir(t);
  assert.deepEqual([post.pecas, post.sugestoes.map((p: any) => p.id).sort()], [[], ["11", "33"]]);
  assert.equal(t.banco.um("select count(*) n from posts_pecas").n, 0);
  await ligar(t, "instagram:a", ["11"]);
  const depois = await abrir(t);
  assert.deepEqual([depois.pecas, depois.sugestoes.map((p: any) => p.id)], [[{ id: "11", nome: "Camiseta Goku - Dragon Ball", foto: PEQUENA }], ["33"]]);
});

test("ligar, trocar e desligar, guardando quem ligou primeiro", async () => {
  const t = preparar();
  await catalogo(t);
  await publicar(t, "instagram:a", "2026-12-10T15:00:00Z");
  assert.equal((await ligar(t, "instagram:a", ["11", "11"])).status, 200);
  const [primeira] = t.banco.todos("select * from posts_pecas");
  assert.deepEqual([primeira.peca_id, primeira.criado_por], ["11", EMAIL]);
  t.avancar(60);
  await ligar(t, "instagram:a", ["11", "22"]);
  assert.deepEqual(t.banco.um("select * from posts_pecas where peca_id = '11'"), primeira);
  await publicar(t, "instagram:a", "2026-12-10T15:00:00Z", "Outro título", 300);
  assert.equal((await abrir(t)).pecas.length, 2);
  await ligar(t, "instagram:a", []);
  assert.equal(t.banco.um("select count(*) n from posts_pecas").n, 0);
});

test("peça ou post que não existe, ou envio torto, não grava nada", async () => {
  const t = preparar();
  await catalogo(t);
  await publicar(t, "instagram:a", "2026-12-10T15:00:00Z");
  await ligar(t, "instagram:a", ["22"]);
  t.banco.db.exec("insert into pecas (id, nome, atualizado_em) values ('shopee:x', 'Peça da Shopee', '2026-12-01')");
  for (const [post, pecas] of [["instagram:z", ["11"]], ["instagram:a", ["11", "99"]], ["instagram:a", ["shopee:x"]], ["instagram:a", "11"], ["instagram:a", [11]], [null, []], ["instagram:a", Array(31).fill("11")]]) {
    const r = await ligar(t, post, pecas);
    assert.equal(r.status, 400, JSON.stringify([post, pecas]));
    assert.ok(r.dados.mensagem);
  }
  assert.deepEqual(t.banco.todos("select peca_id from posts_pecas"), [{ peca_id: "22" }]);
});

test("a busca acha a peça do catálogo sem ligar para acento", async () => {
  const t = preparar();
  await catalogo(t);
  t.banco.db.exec("insert into pecas (id, nome, atualizado_em) values ('shopee:goku', 'Goku da Shopee', '2026-12-01')");
  const buscar = async (texto: string) => (await t.pedir(`/api/pecas?busca=${encodeURIComponent(texto)}`)).dados.pecas.map((p: any) => p.id);
  assert.deepEqual(await buscar("gokú"), ["11"]);
  assert.deepEqual((await buscar("ball dragon")).sort(), ["11", "33"]);
  assert.deepEqual(await buscar(" "), []);
});

test("compara 7 dias antes com 7 dias a partir da publicação", async () => {
  const t = preparar();
  // O post é do dia 10: valem de 3 a 9 e de 10 a 16
  await vender(t, { "2026-12-01": 9, "2026-12-02": 9, "2026-12-03": 1, "2026-12-09": 1, "2026-12-10": 2, "2026-12-16": 3, "2026-12-17": 9 });
  await catalogo(t);
  await publicar(t, "instagram:a", "2026-12-10T15:00:00Z");
  assert.equal((await abrir(t)).vendas, null, "sem peça ligada não há o que comparar");
  await ligar(t, "instagram:a", ["11"]);
  assert.deepEqual((await abrir(t)).vendas, { dias: 7, antes: 2, depois: 5 });
});

test("post recente compara só os dias que já passaram", async () => {
  const t = preparar();
  await vender(t, { "2026-12-01": 1, "2026-12-14": 9, "2026-12-15": 1, "2026-12-18": 2, "2026-12-20": 2 });
  await catalogo(t);
  // Às 22h do dia 17 em São Paulo já é dia 18 em UTC
  await publicar(t, "instagram:a", "2026-12-18T15:00:00Z");
  await publicar(t, "instagram:noite", "2026-12-18T01:00:00Z");
  await ligar(t, "instagram:a", ["11"]);
  await ligar(t, "instagram:noite", ["11"]);
  assert.deepEqual((await abrir(t)).vendas, { dias: 3, antes: 1, depois: 4 });
  assert.equal((await abrir(t, "instagram:noite")).vendas.dias, 4);
});

test("sem data, ou antes do primeiro pedido do painel, não há comparação", async () => {
  const t = preparar();
  await vender(t, { "2026-12-10": 1 });
  await catalogo(t);
  await publicar(t, "instagram:a", null);
  await publicar(t, "instagram:velho", "2025-05-10T15:00:00Z");
  for (const id of ["instagram:a", "instagram:velho"]) {
    await ligar(t, id, ["11"]);
    const post = await abrir(t, id);
    assert.deepEqual([post.pecas.length, post.vendas], [1, null], id);
  }
});

test("a página da peça lista os posts dela, do mais novo para o mais antigo, mesmo sem venda", async () => {
  const t = preparar();
  await catalogo(t);
  await publicar(t, "instagram:a", "2026-12-01T15:00:00Z", "Antigo", 500);
  await publicar(t, "instagram:b", "2026-12-08T15:00:00Z", "Novo", 80);
  await publicar(t, "instagram:c", "2026-12-09T15:00:00Z", "De outra peça");
  for (const id of ["instagram:a", "instagram:b"]) await ligar(t, id, ["11"]);
  await ligar(t, "instagram:c", ["22"]);
  const { posts, vendas } = (await t.pedir("/api/peca?id=11")).dados;
  assert.equal(vendas, null);
  assert.deepEqual(posts, [
    { id: "instagram:b", rede: "instagram", titulo: "Novo", publicadoEm: "2026-12-08T15:00:00Z", views: 80 },
    { id: "instagram:a", rede: "instagram", titulo: "Antigo", publicadoEm: "2026-12-01T15:00:00Z", views: 500 },
  ]);
});
