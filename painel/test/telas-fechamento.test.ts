// Fechar e reabrir o mês, no Chrome instalado.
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
  previa.teste.banco.db.exec(`delete from fechamentos; ${sql}`);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date("2026-12-20T15:00:00Z"));
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  const ir = async (hash: string, titulo: string) => {
    await p.goto(`${previa.endereco}/#${hash}`);
    await p.locator("main h1", { hasText: titulo }).first().waitFor();
  };
  await p.goto(`${previa.endereco}/#${tela}`);
  await p.locator("main h1").first().waitFor();
  return { p, ir, teste: previa.teste };
}
const semSobra = (p: any) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("fecha novembro em três passos, só com o teclado, e as telas mostram o mês fechado", async (t) => {
  const { p, ir, teste } = await abrir(t, "fechar?mes=2026-11");
  assert.ok(await semSobra(p), "desliza de lado no passo 1");
  await p.getByText("Nenhum anúncio lançado").waitFor();
  const seguir = async (nome: string) => { await p.getByRole("button", { name: nome }).focus(); await p.keyboard.press("Enter"); };
  await seguir("Conferir mesmo assim");
  await p.getByRole("heading", { name: "2. Conferir" }).waitFor();
  assert.ok(await semSobra(p), "desliza de lado no passo 2");
  await p.getByRole("region", { name: "Conta de novembro" }).getByText("Lucro final").waitFor();
  await seguir("Avançar para fechar");
  await p.getByRole("heading", { name: "3. Fechar" }).waitFor();
  assert.equal(teste.banco.um("select count(*) n from fechamentos").n, 0);
  await seguir("Fechar novembro");
  await p.getByText("Novembro está fechado").waitFor();
  assert.ok(await semSobra(p), "desliza de lado fechado");
  assert.equal(teste.banco.um("select count(*) n from fechamentos").n, 1);
  assert.equal(await p.locator(".nav-lateral [aria-current]").innerText(), "Financeiro");
  await ir("financeiro?de=2026-11-01&ate=2026-11-30", "Financeiro");
  await p.getByText("Fechado em 20/12/2026").waitFor();
  assert.ok(await semSobra(p), "Financeiro desliza de lado");
  await ir("geral?de=2026-11-01&ate=2026-11-30", "Visão geral");
  await p.getByText("Mês fechado em 20/12/2026").waitFor();
});

test("mudança depois do fechamento mostra a diferença, e reabrir volta à conferência", async (t) => {
  const { p, ir, teste } = await abrir(t, "geral", { largura: 1280 });
  const { atual } = (await teste.pedir("/api/fechamento?mes=2026-11")).dados;
  assert.equal((await teste.pedir("/api/fechamento", { corpo: { mes: "2026-11", lucroFinal: atual.lucroFinal } })).status, 201);
  teste.banco.db.exec("update pedidos set lucro = lucro - 1000 where pago_em < '2026-12-01'");
  await ir("financeiro?de=2026-11-01&ate=2026-11-30", "Financeiro");
  await p.getByText("mudou depois de fechado").waitFor();
  await p.getByRole("link", { name: "Ver fechamento" }).first().click();
  await p.getByText("mudou depois de fechado").waitFor();
  await p.getByRole("button", { name: "Reabrir novembro" }).click();
  await p.getByRole("heading", { name: "1. Pendências" }).waitFor();
  assert.ok(teste.banco.um("select reaberto_em from fechamentos").reaberto_em);
});

test("Visão geral e Vendas de um mês fechado que mudou avisam, levam ao fechamento e não misturam contagens", async (t) => {
  const { p, ir, teste } = await abrir(t, "geral");
  const { atual } = (await teste.pedir("/api/fechamento?mes=2026-11")).dados;
  await teste.pedir("/api/fechamento", { corpo: { mes: "2026-11", lucroFinal: atual.lucroFinal } });
  teste.banco.db.exec("update pedidos set situacao = 'cancelado', lucro = 0 where id = (select min(id) from pedidos where pago_em < '2026-12-01')");
  const canais = (await teste.pedir("/api/resumo?de=2026-11-01&ate=2026-11-30")).dados.canais;
  const vivos = canais.reduce((s: number, c: any) => s + c.pedidos, 0);
  assert.notEqual(vivos, atual.pedidos);
  for (const [tela, titulo] of [["vendas", "Vendas"], ["geral", "Visão geral"]]) {
    await ir(`${tela}?de=2026-11-01&ate=2026-11-30`, titulo);
    await p.getByText("mudou depois de fechado").waitFor();
    assert.ok(await semSobra(p), `${titulo} desliza de lado`);
  }
  await p.locator("section.cartao", { has: p.getByRole("heading", { name: "Por canal" }) }).locator(".cartao-topo").getByText(new RegExp(`^${vivos} pedido`)).waitFor();
  await p.getByRole("link", { name: "Ver fechamento" }).click();
  await p.getByRole("button", { name: "Reabrir novembro" }).waitFor();
});

test("mês em andamento e mês sem gasto dizem por que não fecham", async (t) => {
  const { p, ir } = await abrir(t, "fechar?mes=2026-12", { largura: 1280 });
  await p.getByText("a partir de 01/01/2027").waitFor();
  assert.ok(await p.getByRole("button", { name: /Conferir/ }).isDisabled());
  await ir("fechar?mes=2026-10", "Fechar outubro");
  await p.getByRole("link", { name: "Cadastrar gastos" }).click();
  await p.locator("main h1", { hasText: "Gastos" }).waitFor();
});

test("se os números mudarem antes do clique final, a tela pede para conferir de novo", async (t) => {
  const { p, teste } = await abrir(t, "fechar?mes=2026-11", { largura: 1280 });
  await p.getByRole("button", { name: "Conferir mesmo assim" }).click();
  await p.getByRole("button", { name: "Avançar para fechar" }).click();
  teste.banco.db.exec("update pedidos set lucro = lucro - 100 where pago_em < '2026-12-01'");
  await p.getByRole("button", { name: "Fechar novembro" }).click();
  await p.getByRole("alert").getByText("mudaram").waitFor();
  await p.getByRole("button", { name: "Conferir de novo" }).click();
  await p.getByRole("heading", { name: "1. Pendências" }).waitFor();
  assert.equal(teste.banco.um("select count(*) n from fechamentos").n, 0);
});
