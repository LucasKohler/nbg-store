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
const TELAS = {
  geral: "Visão geral", financeiro: "Financeiro", vendas: "Vendas", frete: "Frete", "frete?ver=loja": "Frete", pedidos: "Pedidos", "pedidos?situacao=sem_frete": "Pedidos", produtos: "Produtos", "produtos?grupo=parada": "Produtos",
  conteudo: "Conteúdo", importar: "Importar", ajustes: "Ajustes", "ajustes?aba=pecas": "Ajustes", "ajustes?aba=conexoes": "Ajustes",
};

for (const comDados of [true, false]) {
  test(`as telas cabem em 360 pixels ${comDados ? "com dados" : "com o banco vazio"}`, async (t) => {
    const { p, ir } = await abrir(t, "geral", { comDados });
    const telas = Object.entries({ ...TELAS, ...(comDados && { "pedidos?pedido=2": "Pedido #1042", "pedidos?pedido=5": "Pedido #1045", "peca?id=22": "Oversized Scorpion", "peca?id=33": "Caneca", "post?id=youtube:a": "Como nasce uma estampa" }) });
    for (const [hash, titulo] of telas) {
      await ir(hash, titulo);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${hash} desliza de lado`);
      assert.equal(await p.locator(".nav-lateral [aria-current]").count(), 1);
      assert.doesNotMatch(await p.locator("main").innerText(), /\b(undefined|null|NaN|false)\b|\[object/, `${hash} mostra valor quebrado`);
      const menu = await p.locator(".barra-inferior button").boundingBox();
      assert.ok(menu.x + menu.width <= 360, "o menu não cabe");
    }
  });
}

test("nome com HTML aparece como texto", async (t) => {
  const { p, ir } = await abrir(t, "produtos");
  await ir("produtos", "Produtos");
  await p.getByText("Caneca <img src=x onerror=alert(1)>").waitFor();
  await ir("ajustes?aba=pecas", "Ajustes");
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
  await p.locator(".gaveta tfoot", { hasText: "R$ 24,91" }).waitFor();
  await p.getByRole("button", { name: "Desfazer" }).click();
  await p.locator(".gaveta tfoot", { hasText: "sem dado" }).waitFor();
  assert.equal(await p.locator(".recado p").count(), 0);
});

test("peça devolvida pode voltar para venda e o filtro fica no endereço", async (t) => {
  const { p } = await abrir(t, "pedidos?pedido=5");
  await p.getByLabel(/quantas voltaram/).selectOption("1");
  await p.getByRole("button", { name: "Gravar volta" }).click();
  await p.locator("tfoot", { hasText: "-R$ 26,39" }).first().waitFor();
  await p.getByRole("link", { name: "Voltar aos pedidos" }).click();
  const situacao = p.getByRole("group", { name: "Situação" });
  await situacao.getByRole("link", { name: "Devolvidos 1" }).click();
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await p.reload();
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  assert.match(await situacao.locator("[aria-current]").innerText(), /Devolvidos/);
  await p.locator("tbody a").click();
  await p.getByRole("link", { name: "Voltar aos pedidos" }).click();
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  // Trocar de filtro não tira o foco de quem usa o teclado
  await situacao.getByRole("link", { name: "Cancelados 1" }).focus();
  await p.keyboard.press("Enter");
  await p.locator("tbody", { hasText: "Cancelado" }).waitFor();
  assert.match(await p.evaluate(() => (document.activeElement as HTMLElement).textContent!), /Cancelados/);
  await p.getByLabel("Canal").focus();
  await p.getByLabel("Canal").selectOption("shopee");
  await p.getByText("Nenhum pedido pago neste filtro.").waitFor();
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLSelectElement).name), "canal");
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
  // Sem data de publicação, não dá para dizer se é do período: a tela avisa onde ele está
  await p.getByText('1 post sem data de publicação: só em "Todos os posts".').waitFor();
  await p.getByRole("link", { name: "Todos os posts" }).click();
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
  const { p, ir, teste } = await abrir(t, "geral");
  teste.banco.db.exec("update pedidos set estornado = 3000 where id = '2'");
  await ir("pedidos?pedido=2", "Pedido #1042");
  await p.getByLabel(/quantas voltaram/).selectOption("1");
  await p.getByRole("button", { name: "Gravar volta" }).click();
  await p.getByText("voltou para venda").waitFor();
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
  await ir("vendas", "Vendas");
  await p.getByRole("region", { name: "Resultado por canal" }).getByText("Shopee").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Vendas desliza de lado");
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
  await ir("conteudo?posts=todos", "Conteúdo");
  await p.getByRole("link", { name: "Camiseta nova" }).waitFor();
});

test("sem frete: digita na linha, aperta Enter e o pedido sai da lista", async (t) => {
  const { p, teste } = await abrir(t, "pedidos?situacao=sem_frete", { largura: 1280 });
  teste.banco.db.exec("update pedidos set frete_loja = null, lucro = null, pendencias = '[\"frete\"]' where id = '1'");
  await p.reload();
  await p.getByLabel("Frete do pedido 1041 (R$)").fill("doze");
  await p.keyboard.press("Enter");
  await p.locator('[name=freteLoja][aria-invalid="true"]').waitFor();
  await p.getByLabel("Frete do pedido 1041 (R$)").fill("12,00");
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await p.waitForFunction(() => document.activeElement?.closest("tr")?.textContent?.includes("#1044"));
  assert.equal(teste.banco.um("select frete_digitado from pedidos where id = '1'").frete_digitado, 1200);
});

test("no computador, o pedido abre ao lado da lista e leva ao próximo sem frete", async (t) => {
  const { p, teste } = await abrir(t, "pedidos", { largura: 1440 });
  teste.banco.db.exec("update pedidos set frete_loja = null, lucro = null, pendencias = '[\"frete\"]' where id = '2'");
  await p.getByRole("link", { name: "#1044" }).click();
  await p.getByRole("heading", { name: "Pedido #1044" }).waitFor();
  assert.ok(await p.getByRole("link", { name: "#1041" }).isVisible());
  await p.getByRole("link", { name: "Próximo: #1042" }).click();
  await p.getByRole("heading", { name: "Pedido #1042" }).waitFor();
});

test("a Visão geral compara com o mês anterior, e o período escolhido vai junto para as outras telas", async (t) => {
  const { p } = await abrir(t, "geral", { largura: 1440 });
  await p.getByText("Comparado com 1 a 20 de novembro").waitFor();
  await p.locator(".kpi-cartao", { hasText: "Vendas" }).getByText("antes: R$ 214,80").waitFor();
  await p.locator(".filtro summary").click();
  await p.getByLabel("De", { exact: true }).fill("01/11/2026");
  await p.getByLabel("Até", { exact: true }).fill("30/11/2026");
  await p.getByRole("button", { name: "Ver período" }).click();
  await p.getByText("Sem período anterior para comparar").waitFor();
  await p.locator(".nav-lateral").getByRole("link", { name: "Financeiro" }).click();
  await p.getByRole("heading", { name: "Financeiro" }).waitFor();
  await p.locator("tbody tr", { hasText: "Peças vendidas" }).getByText("R$ 214,80").waitFor();
  assert.ok(p.url().includes("de=2026-11-01"));
});

test("a planilha do Financeiro abre no Excel em português", async (t) => {
  const { p } = await abrir(t, "financeiro");
  const [arquivo] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Baixar planilha" }).click()]);
  const { readFile } = await import("node:fs/promises");
  const linhas = (await readFile(await arquivo.path(), "utf8")).split("\r\n");
  assert.equal(linhas[0], "\uFEFFLinha;1 a 20 de dezembro;1 a 20 de novembro");
  assert.ok(linhas.some((l) => /^Custo das peças;-\d+,\d{2};-90,00$/.test(l)), linhas.join("|"));
});

test("testar um preço muda taxa e imposto junto, e o preço de hoje dá o lucro de hoje", async () => {
  const { lucroComPreco } = await import("../publico/telas/peca.js" as string);
  const hoje = { preco: 10000, custo: 4000, lucro: 3500, proporcional: 0.1 };
  assert.deepEqual(lucroComPreco(hoje, 10000), { lucro: 3500, margem: 0.35 });
  assert.deepEqual(lucroComPreco(hoje, 12000), { lucro: 5300, margem: 5300 / 12000 });
  assert.equal(lucroComPreco(hoje, 5000).lucro, -1000);
});

test("com todos os pedidos incompletos, a conta fica sem dado na tela e na planilha", async (t) => {
  const { p, teste } = await abrir(t, "financeiro", { largura: 1280 });
  teste.banco.db.exec("update pedidos set lucro = null, pendencias = '[\"taxa\"]' where pago_em >= '2026-12-01'");
  await p.reload();
  const custo = p.locator("tbody tr", { hasText: "Custo das peças" });
  await custo.getByText("sem dado").waitFor();
  assert.doesNotMatch(await p.locator("table").innerText(), /-100%/);
  const [arquivo] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Baixar planilha" }).click()]);
  const { readFile } = await import("node:fs/promises");
  assert.match(await readFile(await arquivo.path(), "utf8"), /Custo das peças;;-90,00/);
});

test("engajamento sem nenhuma interação conhecida é sem dado, e link estranho não vira botão", async (t) => {
  const { p, ir, teste } = await abrir(t, "conteudo", { largura: 1280 });
  teste.banco.db.exec("update medidas set curtidas = null, comentarios = null, compartilhamentos = null, salvos = null where post_id = 'youtube:a'");
  teste.banco.db.exec("update posts set link = 'javascript:alert(1)' where id = 'youtube:a'");
  await p.reload();
  await p.locator("section", { has: p.getByRole("heading", { name: "YouTube", level: 2 }) }).getByText("sem dado").waitFor();
  await ir("post?id=instagram:b", "Prensa ao vivo");
  await p.getByRole("link", { name: "Abrir no Instagram" }).waitFor();
  await ir("post?id=youtube:a", "Como nasce uma estampa");
  assert.equal(await p.locator("main a[target=_blank]").count(), 0);
});

test("dia sem o valor vendido não ganha ponto no zero do gráfico", async (t) => {
  const { p, ir, teste } = await abrir(t, "geral?de=2026-12-20&ate=2026-12-20", { largura: 1280 });
  assert.equal(await p.locator("circle.ponto").count(), 1);
  teste.banco.db.exec("update pedidos set frete_cliente = null, lucro = null, pendencias = '[\"frete_cliente\"]' where id = '1'");
  await p.reload();
  await p.locator(".dica", { hasText: "sem dado" }).waitFor();
  assert.equal(await p.locator("circle.ponto").count(), 0);
});

test("em monitor largo, todas as telas vão até a borda direita", async (t) => {
  const { p, ir } = await abrir(t, "geral", { largura: 1920 });
  for (const [hash, titulo] of Object.entries({ ...TELAS, gastos: "Gastos", fechar: "Fechar", "pedidos?pedido=2": "Pedido #1042", "peca?id=22": "Oversized Scorpion", "post?id=youtube:a": "Como nasce uma estampa" })) {
    await ir(hash, titulo);
    // 32 de margem; o último bloco da tela encosta nela
    const sobra = await p.evaluate(() => {
      const direitas = [...document.querySelectorAll("main > *")].map((e) => e.getBoundingClientRect().right);
      return document.documentElement.clientWidth - 32 - Math.max(...direitas);
    });
    assert.ok(Math.abs(sobra) <= 1, `${hash} deixa ${sobra} pixels vazios`);
    const ampliacoes = await p.evaluate(() => [...document.querySelectorAll(".grafico svg")].map((s: any) => s.getBoundingClientRect().width / s.viewBox.baseVal.width));
    assert.ok(ampliacoes.every((a: number) => a < 1.15), `${hash} amplia o texto do gráfico: ${ampliacoes}`);
  }
});

test("datas são digitadas em dia/mês/ano, e a que não existe é apontada sem sair da tela", async (t) => {
  const { p } = await abrir(t, "vendas?de=2026-12-01&ate=2026-12-20", { largura: 1280 });
  await p.locator(".filtro summary").click();
  const [de, ate] = [p.getByLabel("De", { exact: true }), p.getByLabel("Até", { exact: true })];
  assert.deepEqual([await de.inputValue(), await ate.inputValue()], ["01/12/2026", "20/12/2026"]);
  await de.fill("");
  await de.pressSequentially("31022026");
  assert.equal(await de.inputValue(), "31/02/2026");
  await p.getByRole("button", { name: "Ver período" }).click();
  await p.locator('[name=de][aria-invalid="true"]:focus').waitFor();
  await de.fill("05/12/2026");
  await p.getByRole("button", { name: "Ver período" }).click();
  await p.locator(".filtro summary", { hasText: "5 a 20 de dezembro" }).waitFor();
  assert.match(p.url(), /de=2026-12-05&ate=2026-12-20/);
});

test("dá para ver este ano e os últimos 12 meses", async (t) => {
  const { p } = await abrir(t, "geral", { largura: 1280 });
  await p.clock.setFixedTime(new Date("2026-12-20T15:00:00Z"));
  await p.reload();
  const escolher = async (nome: string) => {
    if (!await p.locator(".filtro[open]").count()) await p.locator(".filtro summary").click();
    await p.getByRole("button", { name: nome, exact: true }).click();
  };
  await escolher("Este ano");
  await p.locator(".filtro summary", { hasText: "01/01 a 20/12" }).waitFor();
  await p.getByText("Sem período anterior para comparar").waitFor();
  await escolher("12 meses");
  await p.locator(".filtro summary", { hasText: "21/12/2025 a 20/12/2026" }).waitFor();
  await p.clock.setFixedTime(new Date("2028-02-29T15:00:00Z"));
  await p.reload();
  await escolher("12 meses");
  await p.locator(".filtro summary", { hasText: "01/03/2027 a 29/02/2028" }).waitFor();
});

test("o quadro de para onde foi a venda diz quanto ficou de fora, e some com tudo completo", async (t) => {
  const { p, ir, teste } = await abrir(t, "geral");
  const { atual } = (await teste.pedir("/api/resumo")).dados;
  const fora = ((atual.vendas - atual.receitaCompleta) / 100).toFixed(2).replace(".", ",");
  assert.ok(atual.incompletos.total > 0 && atual.vendas > atual.receitaCompleta);
  const quadro = p.locator(".cartao", { hasText: "Para onde foi cada venda" });
  const texto = (await quadro.innerText()).replace(/\s+/g, " ");
  assert.ok(texto.includes(`${atual.incompletos.total} pedidos ficaram fora deste quadro por falta de dado, somando R$ ${fora}.`), texto);
  await quadro.getByRole("link", { name: "Ver pedidos" }).click();
  await p.locator("main h1", { hasText: "Pedidos" }).waitFor();
  assert.match(p.url(), /situacao=incompleto/);
  teste.banco.db.exec("delete from itens where pedido_id in (select id from pedidos where lucro is null); delete from pedidos where lucro is null");
  await ir("geral", "Visão geral");
  assert.doesNotMatch(await quadro.innerText(), /fora deste quadro/);
});

test("o painel pode ser instalado como aplicativo, mesmo com os arquivos atrás do login", async (t) => {
  const { p } = await abrir(t, "geral");
  // Sem as credenciais, o login recusa o arquivo e o celular não oferece instalar
  assert.equal(await p.locator("link[rel=manifest]").getAttribute("crossorigin"), "use-credentials");
  const cdp = await p.context().newCDPSession(p);
  const { errors, data } = await cdp.send("Page.getAppManifest");
  assert.deepEqual(errors, []);
  const app = JSON.parse(data);
  assert.deepEqual([app.display, app.start_url], ["standalone", "/"]);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // A janela dos testes é anônima, e nela o Chrome nunca instala
  assert.deepEqual(installabilityErrors.map((e: any) => e.errorId).filter((e: string) => e !== "in-incognito"), []);
});

test("com a entrada vencida, o botão recarrega o painel para entrar de novo", async (t) => {
  const { p } = await abrir(t, "geral");
  await p.route("**/api/resumo*", (r: any) => r.fulfill({ status: 403, body: "Acesso negado." }));
  await p.evaluate(() => { location.hash = "geral?canal=site"; });
  await p.getByText("Sua entrada venceu.").waitFor();
  await p.unroute("**/api/resumo*");
  await Promise.all([p.waitForEvent("load"), p.getByRole("button", { name: "Entrar de novo" }).click()]);
  await p.locator("main h1", { hasText: "Visão geral" }).waitFor();
});
