// As telas no Chrome instalado, com o serviço de verdade e o banco em memória.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

async function abrir(t: any, tela: string, { comDados = true, largura = 360 } = {}) {
  const previa = await abrirPrevia(0, comDados);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  t.after(async () => { await contexto.close(); previa.fechar(); assert.deepEqual(erros, []); });
  const ir = async (hash: string, titulo?: string) => {
    await p.goto(`${previa.endereco}/#${hash}`);
    await p.locator("main h1", titulo ? { hasText: titulo } : {}).first().waitFor({ timeout: 5000 });
  };
  await ir(tela);
  return { p, ir, teste: previa.teste };
}
const TELAS = { hoje: "Hoje", pedidos: "Pedidos", produtos: "Produtos", conteudo: "Conteúdo", ajustes: "Ajustes" };

for (const comDados of [true, false]) {
  test(`as cinco telas cabem em 360 pixels ${comDados ? "com dados" : "com o banco vazio"}`, async (t) => {
    const { p, ir } = await abrir(t, "hoje", { comDados });
    const telas = Object.entries({ ...TELAS, ...(comDados && { "pedidos?pedido=2": "Pedido #1042", "pedidos?pedido=5": "Pedido #1045" }) });
    for (const [hash, titulo] of telas) {
      await ir(hash, titulo);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${hash} desliza de lado`);
      assert.equal(await p.locator("nav [aria-current]").count(), 1);
      const menu = await p.locator("nav a").last().boundingBox();
      assert.ok(menu.x + menu.width <= 360, "o menu não cabe");
    }
  });
}

test("nome com HTML aparece como texto", async (t) => {
  const { p, ir } = await abrir(t, "produtos");
  await ir("produtos", "Produtos");
  await p.getByText("Caneca <img src=x onerror=alert(1)>").waitFor();
  await ir("ajustes", "Ajustes");
  await p.getByRole("heading", { name: /Caneca <img/ }).waitFor();
  assert.equal(await p.locator("main img").count(), 0);
});

test("dá para gravar um custo só com o teclado, e o erro aponta o campo", async (t) => {
  const { p, teste } = await abrir(t, "ajustes", { comDados: false });
  const cartao = p.locator(".cartao", { hasText: "Peças e embalagem" });
  await cartao.getByLabel("Custo de").focus();
  await p.keyboard.press("Tab");
  await p.keyboard.type("trinta");
  await p.keyboard.press("Enter");
  await p.locator('[name=valor][aria-invalid="true"]:focus').waitFor();
  await p.keyboard.press("Control+A");
  await p.keyboard.type("1.035,50");
  await p.keyboard.press("Enter");
  await p.getByRole("region", { name: "Custos" }).getByText("R$ 1.035,50").waitFor();
  assert.deepEqual(teste.banco.todos("select alvo, valor from custos"), [{ alvo: "tipo:tradicional", valor: 103550 }]);
});

test("frete digitado no pedido mostra o lucro na hora", async (t) => {
  const { p } = await abrir(t, "pedidos?pedido=4");
  await p.getByLabel("Valor (R$)").fill("18");
  await p.getByRole("button", { name: "Gravar frete" }).click();
  await p.locator("tfoot", { hasText: "R$ 24,91" }).waitFor();
});

test("peça devolvida pode voltar para venda e o filtro fica no endereço", async (t) => {
  const { p } = await abrir(t, "pedidos?pedido=5");
  await p.getByLabel(/quantas voltaram/).selectOption("1");
  await p.getByRole("button", { name: "Gravar volta" }).click();
  await p.locator("tfoot", { hasText: "-R$ 26,39" }).waitFor();
  await p.getByRole("link", { name: "Voltar aos pedidos" }).click();
  await p.getByLabel("Situação").selectOption("devolvido");
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await p.reload();
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  assert.equal(await p.getByLabel("Situação").inputValue(), "devolvido");
  await p.locator("tbody a").click();
  await p.getByRole("link", { name: "Voltar aos pedidos" }).click();
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await p.getByLabel("Situação").focus();
  await p.getByLabel("Situação").selectOption("cancelado");
  await p.locator("tbody", { hasText: "Cancelado" }).waitFor();
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLSelectElement).name), "situacao");
});

test("números do TikTok entram na lista", async (t) => {
  const { p } = await abrir(t, "conteudo");
  await p.getByLabel("Link do vídeo").fill("https://www.tiktok.com/@nbgstore.br/video/7450000000000000001");
  await p.getByLabel("Título (opcional)").fill("Vídeo <img src=x onerror=alert(2)>");
  await p.getByLabel("Views", { exact: true }).fill("1.5");
  await p.getByRole("button", { name: "Gravar números" }).click();
  await p.locator('[name=views][aria-invalid="true"]').waitFor();
  await p.getByLabel("Views", { exact: true }).fill("1.234");
  await p.getByRole("button", { name: "Gravar números" }).click();
  await p.locator("tbody tr", { hasText: "Vídeo <img src=x onerror=alert(2)>" }).getByText("1.234").waitFor();
});

test("valor digitado: só o que é número passa", async () => {
  const { lerDecimal, lerInteiro } = await import("../publico/base.js" as string);
  const decimais: [string, number | null][] = [["124,90", 12490], ["R$ 1.234,5", 123450], ["3,69%", 369], ["7.5", 750], ["10", 1000], ["1R2", null], ["1 2", null], ["1.23,4", null], ["-5", null], ["", null]];
  for (const [texto, valor] of decimais) assert.equal(lerDecimal(texto), valor, texto);
  const inteiros: [string, number | null][] = [["1.234", 1234], ["1234", 1234], ["1.5", null], ["1..234", null], ["", null]];
  for (const [texto, valor] of inteiros) assert.equal(lerInteiro(texto), valor, texto);
});

test("estorno parcial também deixa marcar a unidade que voltou", async (t) => {
  const { p, ir, teste } = await abrir(t, "hoje");
  teste.banco.db.exec("update pedidos set estornado = 3000 where id = '2'");
  await ir("pedidos?pedido=2", "Pedido #1042");
  await p.getByLabel(/quantas voltaram/).selectOption("1");
  await p.getByRole("button", { name: "Gravar volta" }).click();
  await p.getByText("(voltou para venda)").waitFor();
  assert.equal(teste.banco.um("select voltou from itens where pedido_id = '2'").voltou, 1);
});

test("tabela colada em Importar grava, some a duplicação e recusa coluna de cliente antes de enviar", async (t) => {
  const { p, ir, teste } = await abrir(t, "importar");
  const envios: string[] = [];
  p.on("request", (r: any) => { if (r.url().endsWith("/api/importar")) envios.push(r.postData()); });
  const gravados = () => teste.banco.um("select count(*) n from pedidos where canal = 'shopee'").n;
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
  const tabela = p.getByLabel("Tabela", { exact: true });
  const enviar = p.getByRole("button", { name: "Enviar" });
  const linhas = Array.from({ length: 60 }, (_, i) => `SP${100 + i}\tpago\t2026-12-10\t"Camiseta ""Z"" - Teste"\t1\t89,90`);
  const topo = "pedido\tsituacao\tpago_em\tpeca\tquantidade\tvalor";
  await tabela.fill(`${topo}\tNome do comprador\n${linhas[0]}\tMaria`);
  await enviar.click();
  await p.getByText("O painel não usa: nome do comprador").waitFor();
  assert.equal(envios.length, 0);
  for (let vez = 0; vez < 2; vez++) {
    await tabela.fill([topo, ...linhas].join("\n"));
    await enviar.click();
    await p.getByText("60 pedido(s) gravado(s).").waitFor();
    await p.getByText("Gravado.", { exact: true }).waitFor();
  }
  assert.deepEqual([envios.length, gravados()], [4, 60]);
  assert.equal(teste.banco.um("select nome from pecas where id like 'shopee:%'").nome, 'Camiseta "Z" - Teste');
  await ir("hoje", "Hoje");
  await p.getByRole("region", { name: "Resultado por canal" }).getByText("Shopee").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Hoje desliza de lado");
  await ir("pedidos?pedido=shopee:SP100", "Pedido #SP100");
  await p.getByText("Shopee. Pago.").waitFor();
});

test("vídeos do TikTok entram em lote por arquivo CSV", async (t) => {
  const { p, ir } = await abrir(t, "importar?envio=videos+tiktok");
  const csv = "\uFEFFlink;titulo;views\r\nhttps://www.tiktok.com/@nbgstore.br/video/7450000000000000008;Camiseta nova;1.234\r\n";
  await p.getByLabel("Arquivo CSV (opcional)").setInputFiles({ name: "videos.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await p.waitForFunction(() => (document.querySelector("textarea") as HTMLTextAreaElement).value.includes("745"));
  await p.getByRole("button", { name: "Enviar" }).click();
  await p.getByText("1 vídeo(s) gravado(s).").waitFor();
  await ir("conteudo", "Conteúdo");
  await p.getByRole("link", { name: "Camiseta nova" }).waitFor();
});
