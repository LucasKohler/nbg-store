// Fotos e posts ligados a peças, no Chrome instalado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

async function abrir(t: any, tela: string, { largura = 360, sql = "" } = {}) {
  const previa = await abrirPrevia(0);
  // Antes de tudo: se o preparo falhar, o servidor aberto prenderia o teste para sempre
  t.after(() => previa.fechar());
  if (sql) previa.teste.banco.db.exec(sql);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  const ir = async (hash: string, titulo: string) => {
    await p.goto(`${previa.endereco}/#${hash}`);
    await p.locator("main h1", { hasText: titulo }).first().waitFor();
  };
  await p.goto(`${previa.endereco}/#${tela}`);
  await p.locator("main h1").first().waitFor();
  const cartao = (nome: string) => p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) });
  const cabe = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  return { p, ir, cartao, cabe, teste: previa.teste };
}
const DEZEMBRO = "de=2026-12-01&ate=2026-12-20";

test("Produtos mostra a foto da peça, e um espaço neutro para a que não tem", async (t) => {
  const { p, ir, cartao, cabe } = await abrir(t, `produtos?${DEZEMBRO}`);
  const linha = (nome: string) => cartao("Peças vendidas").locator("tbody tr", { hasText: nome });
  const foto = linha("Scorpion").locator("img");
  assert.equal(await foto.getAttribute("alt"), "Oversized Scorpion - Mortal Kombat");
  assert.match(await foto.getAttribute("src"), /^https:\/\/acdn-us\.mitiendanube\.com\//);
  assert.equal(await linha("Goku").locator("img").count(), 0);
  assert.equal(await linha("Goku").locator(".miniatura").count(), 1);
  assert.ok(await cabe());
  await ir("peca?id=22", "Oversized Scorpion");
  assert.equal(await p.locator("main img").count(), 1);
});

test("o Instagram mostra os números com e sem anúncio; as outras redes, não", async (t) => {
  const { p, ir, cartao, cabe, teste } = await abrir(t, "post?id=instagram:b");
  const linha = (nome: string) => cartao("Com e sem anúncio").locator("tbody tr", { hasText: nome });
  assert.deepEqual(await linha("Views").locator("td").allInnerTexts(), ["1.800", "21.000", "+19.200"]);
  // Curtidas não vieram em nenhum dos lados: nada de zero inventado
  assert.deepEqual(await linha("Curtidas").locator("td").allInnerTexts(), ["sem dado", "sem dado", "sem dado"]);
  assert.ok(await cabe());
  await ir("conteudo", "Conteúdo");
  assert.equal(await cartao("Seus posts").getByRole("columnheader", { name: "Com anúncio" }).count(), 1);
  assert.ok(await cabe());
  await ir("post?id=youtube:a", "Como nasce uma estampa");
  assert.equal(await cartao("Com e sem anúncio").count(), 0);
  teste.banco.db.exec("update medidas set views_com_anuncio = null, alcance_com_anuncio = null");
  await ir("post?id=instagram:b", "Prensa ao vivo");
  await cartao("Com e sem anúncio").getByText("ainda não informou").waitFor();
  await ir("conteudo", "Conteúdo");
  assert.equal(await cartao("Seus posts").getByRole("columnheader", { name: "Com anúncio" }).count(), 0);
});

test("ligar uma peça pela busca, ver a comparação e tirar", async (t) => {
  const { p, ir, cartao, cabe, teste } = await abrir(t, "post?id=instagram:b");
  await cartao("Peças deste post").getByText("Nenhuma peça ligada").waitFor();
  await p.getByLabel("Buscar peça").fill("scorpion");
  await p.keyboard.press("Enter");
  await p.getByRole("button", { name: "Ligar Oversized Scorpion - Mortal Kombat" }).click();
  await p.getByRole("button", { name: "Tirar Oversized Scorpion - Mortal Kombat" }).waitFor();
  assert.deepEqual(teste.banco.todos("select post_id, peca_id from posts_pecas"), [{ post_id: "instagram:b", peca_id: "22" }]);
  assert.match(await cartao("Vendas destas peças").innerText(), /não prova/);
  assert.ok(await cabe());
  await ir("peca?id=22", "Oversized Scorpion");
  await cartao("Posts que mostraram esta peça").getByRole("link", { name: "Prensa ao vivo" }).waitFor();
  await ir("post?id=instagram:b", "Prensa ao vivo");
  await p.getByRole("button", { name: "Tirar Oversized Scorpion - Mortal Kombat" }).click();
  await cartao("Peças deste post").getByText("Nenhuma peça ligada").waitFor();
  assert.equal(teste.banco.um("select count(*) n from posts_pecas").n, 0);
});

test("a sugestão aparece separada, e só entra com um clique", async (t) => {
  const { p, cartao, teste } = await abrir(t, "post?id=instagram:b", { sql: "update posts set titulo = 'Scorpion chegou' where id = 'instagram:b'", largura: 1280 });
  await cartao("Peças deste post").getByText("Sugestões pelo título").waitFor();
  assert.equal(teste.banco.um("select count(*) n from posts_pecas").n, 0);
  await p.getByRole("button", { name: "Ligar Oversized Scorpion - Mortal Kombat" }).click();
  await p.getByRole("button", { name: "Tirar Oversized Scorpion - Mortal Kombat" }).waitFor();
  assert.equal(await cartao("Peças deste post").getByText("Sugestões pelo título").count(), 0);
});

test("a peça sem venda no período ainda mostra os posts dela", async (t) => {
  const { cartao } = await abrir(t, "peca?id=22&de=2026-10-01&ate=2026-10-31", { sql: "insert into posts_pecas values ('instagram:b', '22', 'teste', '2026-12-10')" });
  await cartao("Sem vendas").waitFor();
  await cartao("Posts que mostraram esta peça").getByRole("link", { name: "Prensa ao vivo" }).waitFor();
});

test("dois cliques seguidos em peças diferentes não perdem a primeira", async (t) => {
  const { p, teste } = await abrir(t, "post?id=instagram:b", { sql: "update posts set titulo = 'Goku e Scorpion' where id = 'instagram:b'", largura: 1280 });
  let soltar = () => {};
  const espera = new Promise<void>((ok) => { soltar = ok; });
  await p.route("**/api/conteudo/post/pecas", async (r: any) => { await espera; await r.continue(); });
  const botao = (verbo: string, nome: string) => p.getByRole("button", { name: `${verbo} ${nome}` });
  await botao("Ligar", "Camiseta Goku - Dragon Ball").click();
  const segundo = botao("Ligar", "Oversized Scorpion - Mortal Kombat");
  assert.ok(await segundo.isDisabled(), "o segundo clique usaria a lista antiga");
  // A busca que chega durante a gravação também espera
  await p.getByLabel("Buscar peça").fill("caneca");
  await p.keyboard.press("Enter");
  const achada = p.getByRole("button", { name: /^Ligar Caneca/ });
  await achada.waitFor();
  assert.ok(await achada.isDisabled());
  soltar();
  await botao("Tirar", "Camiseta Goku - Dragon Ball").waitFor();
  await segundo.click();
  await botao("Tirar", "Oversized Scorpion - Mortal Kombat").waitFor();
  assert.deepEqual(teste.banco.todos("select peca_id from posts_pecas order by peca_id"), [{ peca_id: "11" }, { peca_id: "22" }]);
});

test("se a gravação falhar, a tela avisa e libera os botões", async (t) => {
  const { p } = await abrir(t, "post?id=instagram:b", { sql: "update posts set titulo = 'Goku e Scorpion' where id = 'instagram:b'", largura: 1280 });
  await p.route("**/api/conteudo/post/pecas", (r: any) => r.fulfill({ status: 500, json: { mensagem: "Não deu para gravar." } }));
  await p.getByRole("button", { name: "Ligar Camiseta Goku - Dragon Ball" }).click();
  await p.getByText("Não deu para gravar.").waitFor();
  assert.equal(await p.locator("main li button:disabled").count(), 0);
});

test("Conteúdo separa os posts do período dos antigos, com o ano na data e o crescimento à parte", async (t) => {
  const { p, ir, cartao, cabe, teste } = await abrir(t, "conteudo?de=2026-12-01&ate=2026-12-20", { sql: `
    insert into posts (id, rede, publicado_em, titulo, link) values ('youtube:velho', 'youtube', '2020-10-31T12:00:00Z', 'Vídeo de 2020', 'https://youtu.be/v');
    insert into medidas (post_id, dia, views, curtidas) values ('youtube:velho', '2026-12-20', 59343, 1471);` });
  const linha = cartao("Seus posts").locator("tbody tr", { hasText: "Vídeo de 2020" });
  await cartao("Seus posts").locator("tbody tr").first().waitFor();
  assert.equal(await linha.count(), 0);
  assert.ok(await cabe());
  await p.getByRole("link", { name: "Todos os posts" }).click();
  await linha.getByText("31/10/2020").waitFor();
  assert.ok(await cabe());
  teste.banco.db.exec("update medidas set views = null where post_id like 'instagram:%'");
  await ir("conteudo?de=2026-12-01&ate=2026-12-20&rede=instagram", "Conteúdo");
  await cartao("Instagram").getByText("a rede ainda não informou as views").waitFor();
  // Mês sem post: a rede diz que não teve, em vez de "sem dado"
  await ir("conteudo?de=2026-01-01&ate=2026-01-31&rede=youtube", "Conteúdo");
  await cartao("YouTube").getByText("Nenhum post publicado neste período.").waitFor();
  assert.match(await cartao("YouTube").innerText(), /Crescimento: ainda sem duas leituras neste período\. Medindo desde \d{2}\/12\/2026\./);
});

test("o quadro Conteúdo da Visão geral mostra os mesmos números da tela de Posts, já na primeira leitura", async (t) => {
  const { cartao, cabe, teste, ir } = await abrir(t, "geral?de=2026-12-01&ate=2026-12-20", { sql: `
    delete from medidas; delete from posts;
    insert into posts (id, rede, publicado_em, link) values ('instagram:novo', 'instagram', '2026-12-05T12:00:00+0000', 'https://exemplo.test/p'), ('instagram:outro', 'instagram', '2026-12-06T12:00:00+0000', 'https://exemplo.test/p'),
      ('instagram:velho', 'instagram', '2020-10-31T12:00:00+0000', 'https://exemplo.test/p'), ('youtube:velho', 'youtube', '2020-10-31T12:00:00Z', 'https://exemplo.test/p');
    insert into medidas (post_id, dia, views) values ('instagram:novo', '2026-12-20', 1200), ('instagram:outro', '2026-12-20', 34), ('instagram:velho', '2026-12-20', 9999), ('youtube:velho', '2026-12-20', 500);` });
  const quadro = async () => (await cartao("Conteúdo").innerText()).replace(/\s+/g, " ");
  assert.match(await quadro(), /Instagram 1\.234 views · 2 posts YouTube nenhum post TikTok nenhum post lido/);
  assert.ok(await cabe());
  const periodo = "?de=2026-12-01&ate=2026-12-20";
  const [inicio, tela] = [await teste.pedir(`/api/resumo${periodo}`), await teste.pedir(`/api/conteudo${periodo}`)];
  for (const r of tela.dados.redes) {
    const { posts, views } = inicio.dados.redes.find((x: any) => x.rede === r.rede);
    assert.deepEqual([posts, views], [r.posts, r.views]);
  }
  teste.banco.db.exec("update medidas set views = null");
  await ir("geral?de=2026-12-01&ate=2026-12-20&canal=site", "Visão geral");
  await cartao("Conteúdo").getByText("views sem dado · 2 posts").waitFor();
});
