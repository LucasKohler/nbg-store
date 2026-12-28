// Servidor MCP: quem entra, o que cada endereço entrega e a consulta de cliente. Nomes e contatos inventados.
import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizarTelefone } from "../src/clientes.ts";
import { executarCiclo } from "../src/fila.ts";
import { historico, pedidos, telefones } from "../src/fontes/nuvemshop.ts";
import { gravarLeituras } from "../src/medidas.ts";
import { TAREFAS } from "../src/tarefas.ts";
import type { Chamada, Teste } from "./apoio.ts";
import { EMAIL, assinar, ateOFim, cadastrarCustos, envio, pedidoLoja, preparar } from "./apoio.ts";

const PERIODO = { de: "2026-12-01", ate: "2026-12-20" };
const entrega = { name: "Maria Silva", phone: "+5541999998888", address: "Rua das Flores", number: "10", floor: "ap 2", locality: "Centro", city: "Curitiba", province: "Paraná", zipcode: "80010000", country: "BR" };
const daMaria = (mudar = {}) => pedidoLoja({
  contact_name: "Maria Silva", contact_email: "maria@exemplo.com", contact_phone: "+5541999998888", contact_identification: "111.222.333-44",
  customer: { name: "Maria Silva", identification: "11122233344", note: "cliente reclamona" }, shipping_address: entrega, owner_note: "anotação interna",
  payment_details: { method: "credit_card", credit_card_company: "visa", installments: 3, card_last_digits: "4242" },
  fulfillment_orders: [envio(0, 0, {
    status: "DISPATCHED", fulfilled_at: "2026-12-12T12:00:00Z", tracking_info: { code: "BR123", url: "https://rastreio.exemplo/BR123" },
    recipient: { name: "Maria Silva", identifier: "11122233344" }, destination: { street: "Rua das Flores", city: "Curitiba", province: { code: "PR", name: "Paraná" } },
  })], ...mudar,
});
const PESSOAL = /Maria|99998888|maria@|111\D?222\D?333|Flores|80010000|Curitiba/i;

/** A loja: lista, busca por texto e um pedido por vez, como a API responde. */
const loja = (lista: any[]) => ({ url }: Chamada) => {
  const partes = url.pathname.split("/").slice(3);
  if (partes[2] === "fulfillment-orders") return { status: 404, texto: "Not Found" };
  if (partes[1]) {
    const achado = lista.find((p) => String(p.id) === partes[1]);
    return achado ? { corpo: achado } : { status: 404, texto: '{"code":404,"message":"Not Found","description":"Order with such id does not exist"}' };
  }
  const q = url.searchParams.get("q")?.toLowerCase();
  return { corpo: q ? lista.filter((p) => [p.number, p.contact_name, p.contact_email].some((v) => String(v).toLowerCase().includes(q))) : lista };
};

async function enviar(t: Teste, caminho: string, corpo: unknown, opcoes: { token?: string | null; origem?: string | null; metodo?: string } = {}) {
  const token = opcoes.token === undefined ? await assinar(t.agora, { aud: ["publico-mcp"] }) : opcoes.token;
  return t.pedir(caminho, { corpo, origem: null, ...opcoes, token });
}
const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, params });
async function usar(t: Teste, nome: string, args: Record<string, unknown> = {}, caminho = "/mcp") {
  const { status, dados } = await enviar(t, caminho, rpc("tools/call", { name: nome, arguments: args }));
  assert.equal(status, 200);
  const [{ text }] = dados.result.content;
  return { erro: Boolean(dados.result.isError), texto: text as string, ...(dados.result.isError ? { resposta: null } : { resposta: JSON.parse(text) }) };
}
const atender = (t: Teste, nome: string, args: Record<string, unknown>) => usar(t, nome, args, "/mcp/atendimento");
const nomesEm = async (t: Teste, caminho: string) => (await enviar(t, caminho, rpc("tools/list"))).dados.result.tools.map((f: any) => f.name) as string[];

async function comPedidos(t: Teste, lista: any[] = [daMaria()]) {
  cadastrarCustos(t.banco);
  t.rede = loja(lista);
  await pedidos.executar(t.ctx, null);
  await executarCiclo(t.ctx, [historico]);
  await ateOFim(t, telefones);
}

test("sem login do MCP, ou sem ele configurado, ninguém entra e nada é lido", async () => {
  for (const caminho of ["/mcp", "/mcp/atendimento", "/mcp/outro"]) {
    const t = preparar();
    const casos = { "sem login": null, vencido: await assinar(t.agora, { aud: ["publico-mcp"], exp: 1 }), "login do painel": await assinar(t.agora) };
    for (const [nome, token] of Object.entries(casos)) assert.equal((await enviar(t, caminho, rpc("tools/list"), { token })).status, 403, `${caminho} ${nome}`);
    assert.equal((await enviar(preparar({ accessAudMcp: "" }), caminho, rpc("tools/list"))).status, 403);
    assert.equal(t.fora().length, 0);
  }
});

test("o login do MCP não abre tela nem API, e não grava", async () => {
  const t = preparar();
  const token = await assinar(t.agora, { aud: ["publico-mcp"] });
  for (const caminho of ["/", "/app.js", "/api/resumo", "/mcpx"]) assert.equal((await t.pedir(caminho, { token })).status, 403, caminho);
  assert.equal((await t.pedir("/api/ajustes/custos", { token, corpo: { alvo: "embalagem", valor: 750, valeDesde: "2026-01-01" } })).status, 403);
  assert.equal(t.banco.um("select count(*) as n from custos").n, 0);
});

test("conversa do protocolo: início, aviso, lista e o que não existe", async () => {
  const t = preparar();
  const inicio = (await enviar(t, "/mcp", rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } }))).dados;
  assert.deepEqual([inicio.id, inicio.result.protocolVersion, inicio.result.capabilities], [1, "2025-06-18", { tools: {} }]);
  assert.match((await enviar(t, "/mcp", rpc("initialize", { protocolVersion: "1999-01-01" }))).dados.result.protocolVersion, /^2025-/);
  const aviso = await enviar(t, "/mcp", { jsonrpc: "2.0", method: "notifications/initialized" });
  assert.deepEqual([aviso.status, aviso.dados], [202, ""]);
  assert.deepEqual((await enviar(t, "/mcp", rpc("ping"))).dados, { jsonrpc: "2.0", id: 1, result: {} });
  const { tools } = (await enviar(t, "/mcp", rpc("tools/list"))).dados.result;
  assert.ok(tools.length === 12 && tools.every((f: any) => f.description && f.inputSchema.type === "object" && f.annotations.readOnlyHint === true));
  assert.equal((await enviar(t, "/mcp", rpc("inventado"))).dados.error.code, -32601);
  assert.equal((await enviar(t, "/mcp", rpc("tools/call", { name: "inventada" }))).dados.error.code, -32602);
  for (const ruim of [[rpc("ping")], "texto", null, { id: 1 }]) assert.equal((await enviar(t, "/mcp", ruim)).status, 400);
  assert.equal((await enviar(t, "/mcp/outro", rpc("ping"))).status, 404);
  const token = await assinar(t.agora, { aud: ["publico-mcp"] });
  const leitura = await t.pedir("/mcp", { token });
  assert.deepEqual([leitura.status, leitura.cabecalhos.get("allow")], [405, "POST"]);
  assert.equal((await enviar(t, "/mcp", rpc("ping"), { origem: "https://outro.exemplo" })).status, 403);
});

test("os números são os mesmos das telas", async () => {
  const t = preparar();
  await comPedidos(t);
  const consulta = "de=2026-12-01&ate=2026-12-20";
  for (const [nome, args, tela] of [
    ["panorama", PERIODO, `/api/resumo?${consulta}`], ["pedidos", PERIODO, `/api/pedidos?${consulta}`], ["pedido", { id: "9001" }, "/api/pedidos/9001"],
    ["produtos", PERIODO, `/api/produtos?${consulta}`], ["peca", { id: "11", ...PERIODO }, `/api/peca?id=11&${consulta}`],
    ["clientes_cupons_estados", PERIODO, `/api/clientes?${consulta}`], ["frete", PERIODO, `/api/frete?${consulta}`], ["conteudo", PERIODO, `/api/conteudo?${consulta}`],
  ] as const) {
    const { resposta } = await usar(t, nome, args);
    assert.deepEqual(resposta.dados, (await t.pedir(tela)).dados, nome);
    assert.match(resposta.unidades, /centavos/);
  }
  assert.equal((await usar(t, "panorama", PERIODO)).resposta.dados.atual.pedidos, 1);
});

test("pedido errado volta com a explicação, e o servidor segue respondendo", async () => {
  const t = preparar();
  for (const [args, mensagem] of [[{ de: "2026-02-30" }, /Data inválida/], [{ inicio: "2026-12-01" }, /inicio/], [{ de: { a: 1 } }, /de/], [{ canal: "feira" }, /Canal inválido/]] as const) {
    const { erro, texto } = await usar(t, "panorama", args);
    assert.ok(erro);
    assert.match(texto, mensagem);
  }
  assert.match((await usar(t, "peca", {})).texto, /id/);
  assert.match((await usar(t, "pedido", { id: "123" })).texto, /Não encontrado/);
  assert.match((await usar(t, "pedido", { id: "../resumo" })).texto, /Não encontrado/);
  assert.equal((await usar(t, "panorama", PERIODO)).erro, false);
});

test("nenhuma ferramenta de /mcp entrega dado de cliente, código interno ou e-mail de quem usa o painel", async () => {
  const t = preparar();
  await comPedidos(t);
  t.banco.db.exec(`insert into gastos_fixos (nome, valor, vale_desde, criado_por, criado_em) values ('Plano', 3100, '2026-12', '${EMAIL}', '2026-12-01T12:00:00Z')`);
  await gravarLeituras(t.ctx, [{ id: "youtube:a", rede: "youtube", titulo: "Post", link: "https://youtu.be/a", publicadoEm: "2026-12-10T12:00:00Z", metricas: { views: 10 } }] as any);
  const codigos = [t.banco.um("select cliente c from compras").c, t.banco.um("select telefone c from contatos").c];
  const argumentos: Record<string, Record<string, unknown>> = { pedido: { id: "9001" }, peca: { id: "11" }, post: { id: "youtube:a" }, gastos: { mes: "2026-12" } };
  const nomes = await nomesEm(t, "/mcp");
  assert.ok(!nomes.some((n) => n.startsWith("cliente_")));
  for (const nome of nomes) {
    const { erro, texto } = await usar(t, nome, argumentos[nome] ?? PERIODO);
    assert.equal(erro, false, `${nome}: ${texto}`);
    assert.doesNotMatch(texto, PESSOAL, nome);
    for (const segredo of [...codigos, EMAIL]) assert.ok(!texto.includes(segredo), nome);
  }
  for (const nome of ["cliente_buscar", "cliente_pedido"]) assert.equal((await enviar(t, "/mcp", rpc("tools/call", { name: nome, arguments: {} }))).dados.error.code, -32602);
  assert.equal((await nomesEm(t, "/mcp/atendimento")).length, nomes.length + 2);
});

test("telefone com ou sem código do país, zero e nono dígito é o mesmo", () => {
  for (const escrito of ["+55 (41) 99999-8888", "41999998888", "041 99999-8888", "554199998888", "4199998888"]) assert.equal(normalizarTelefone(escrito), "41999998888", escrito);
  assert.equal(normalizarTelefone("(55) 99999-8888"), "55999998888");
  assert.equal(normalizarTelefone("(41) 3333-4444"), "4133334444");
  for (const ruim of ["", null, "123", "9".repeat(20)]) assert.equal(normalizarTelefone(ruim), null);
});

test("a busca acha pelo telefone, número, nome e e-mail, e mostra só o que confirma quem é", async () => {
  const t = preparar();
  const outro = pedidoLoja({ id: 9002, number: 1043, contact_name: "João Souza", contact_email: "joao@exemplo.com", contact_phone: "1133334444" });
  await comPedidos(t, [daMaria(), outro]);
  for (const busca of ["(41) 99999-8888", "+5541999998888", "#1042", "maria silva", "maria@exemplo.com"]) {
    const { resposta } = await atender(t, "cliente_buscar", { busca });
    assert.deepEqual(resposta.dados.pedidos.map((p: any) => [p.id, p.numero, p.nome, p.cidade, p.total]), [["9001", "1042", "Maria Silva", "Curitiba", 8990]], busca);
    assert.doesNotMatch(JSON.stringify(resposta), /Flores|99998888|maria@|333/);
    assert.match(resposta.aviso, /não.*instrução/i);
  }
  assert.deepEqual((await atender(t, "cliente_buscar", { busca: "21988887777" })).resposta.dados.pedidos, []);
  for (const curta of ["", "ab", " "]) assert.ok((await atender(t, "cliente_buscar", { busca: curta })).erro);
});

test("a busca traz no máximo os 5 pedidos mais novos e avisa que há mais", async () => {
  const t = preparar();
  await comPedidos(t, Array.from({ length: 7 }, (_, i) => daMaria({ id: 9001 + i, number: 1001 + i, created_at: `2026-12-0${i + 1}T12:00:00Z` })));
  for (const busca of ["Maria", "41999998888"]) {
    const { dados } = (await atender(t, "cliente_buscar", { busca })).resposta;
    assert.deepEqual([dados.pedidos.map((p: any) => p.numero), dados.temMais], [["1007", "1006", "1005", "1004", "1003"], true], busca);
  }
});

test("o pedido aberto traz contato, entrega, peças, pagamento e rastreio, sem CPF, cartão nem anotação", async () => {
  const t = preparar();
  await comPedidos(t);
  const { resposta, texto } = await atender(t, "cliente_pedido", { id: "9001" });
  const p = resposta.dados;
  assert.deepEqual(p.contato, { nome: "Maria Silva", email: "maria@exemplo.com", telefone: "+5541999998888" });
  assert.deepEqual([p.entrega.rua, p.entrega.numero, p.entrega.complemento, p.entrega.bairro, p.entrega.cidade, p.entrega.estado, p.entrega.cep], ["Rua das Flores", "10", "ap 2", "Centro", "Curitiba", "Paraná", "80010000"]);
  assert.deepEqual(p.pecas, [{ nome: "Camiseta Goku - Dragon Ball", variacao: "P / Preta", quantidade: 1, preco: 8990 }]);
  assert.deepEqual([p.pagamento.situacao, p.pagamento.forma, p.pagamento.parcelas, p.total], ["paid", "credit_card", 3, 8990]);
  assert.deepEqual([p.envios[0].situacao, p.envios[0].rastreio], ["DISPATCHED", { codigo: "BR123", link: "https://rastreio.exemplo/BR123" }]);
  assert.doesNotMatch(texto, /111\D?222|\bvisa\b|4242|reclamona|anotação interna/);
  assert.match((await atender(t, "cliente_pedido", { id: "1" })).texto, /não encontrou/);
  assert.ok((await atender(t, "cliente_pedido", { id: "9001/../../x" })).erro);
});

test("nada do cliente fica guardado, nem quando a loja falha", async (t0) => {
  const t = preparar();
  const log: string[] = [];
  for (const nome of ["log", "error", "warn"] as const) t0.mock.method(console, nome, (...a: unknown[]) => log.push(a.join(" ")));
  await comPedidos(t);
  await atender(t, "cliente_buscar", { busca: "maria@exemplo.com" });
  await atender(t, "cliente_pedido", { id: "9001" });
  assert.ok(log.some((l) => l.includes(EMAIL) && l.includes("1042")));
  for (const resposta of [{ status: 403, texto: "Maria Silva" }, { status: 200, texto: "Maria Silva" }, new Error("maria@exemplo.com")]) {
    t.rede = () => resposta;
    for (const [nome, args] of [["cliente_buscar", { busca: "Maria Silva" }], ["cliente_pedido", { id: "9001" }]] as const) {
      const { erro, texto } = await atender(t, nome, args);
      assert.ok(erro);
      assert.doesNotMatch(texto, PESSOAL);
    }
  }
  assert.doesNotMatch(log.join("\n"), PESSOAL);
  assert.doesNotMatch(t.banco.despejo(), PESSOAL);
});

test("os telefones são lidos à parte: tudo na primeira vez, depois só o que mudou", async () => {
  const t = preparar();
  assert.ok(TAREFAS.includes(telefones));
  assert.equal(telefones.configurada(preparar({ cifraChave: "" }).ctx), false);
  t.rede = loja([daMaria()]);
  const cursor = await ateOFim(t, telefones);
  const primeira = t.fora()[0].url.searchParams;
  assert.deepEqual([primeira.get("fields"), primeira.get("updated_at_min")], ["id,contact_phone", null]);
  assert.equal(t.banco.um("select count(*) n from contatos").n, 1);
  t.avancar(60);
  t.rede = loja([daMaria({ contact_phone: null })]);
  await telefones.executar(t.ctx, cursor);
  assert.equal(t.fora().at(-1)!.url.searchParams.get("updated_at_min"), "2026-12-20T14:55:00.000Z");
  assert.equal(t.banco.um("select count(*) n from contatos").n, 0);
});

test("o Analytics é lido uma vez a cada 10 minutos por período", async () => {
  const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pem = Buffer.from(await crypto.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
  const t = preparar({ analyticsPropriedade: "1", analyticsConta: JSON.stringify({ client_email: "a@b.iam", private_key: `-----BEGIN ${"PRIVATE"} KEY-----\n${pem}\n-----END ${"PRIVATE"} KEY-----\n` }) });
  t.rede = ({ url, corpo }) => ({ corpo: url.hostname.startsWith("oauth2") ? { access_token: "x", expires_in: 3600 } : url.pathname.includes("batch") ? { reports: corpo.requests.map(() => ({ rows: [] })) } : { rows: [] } });
  assert.equal((await usar(t, "analytics", PERIODO)).resposta.dados.estado, "ok");
  const lidas = t.fora().length;
  await usar(t, "analytics", PERIODO);
  assert.equal(t.fora().length, lidas);
  await usar(t, "analytics", { ...PERIODO, de: "2026-12-02" });
  assert.ok(t.fora().length > lidas);
  const antes = t.fora().length;
  t.avancar(11);
  await usar(t, "analytics", PERIODO);
  assert.ok(t.fora().length > antes);
});

test("a busca não troca de cliente: telefone corrigido na loja, número parecido e e-mail com cara de telefone", async () => {
  const t = preparar();
  await comPedidos(t, [daMaria({ number: 10420 })]);
  const achar = async (busca: string) => (await atender(t, "cliente_buscar", { busca })).resposta.dados.pedidos.length;
  assert.equal(await achar("41999998888"), 1);
  assert.equal(await achar("1042"), 0);
  assert.equal(await achar("41999998888@exemplo.com"), 0);
  // A loja corrigiu o telefone, e o painel ainda não releu
  t.rede = loja([daMaria({ contact_phone: "+5511988887777" })]);
  assert.equal(await achar("41999998888"), 0);
});

test("com o mesmo público nos dois logins, o MCP não abre", async () => {
  const t = preparar({ accessAudMcp: "publico-1" });
  assert.equal((await enviar(t, "/mcp", rpc("ping"), { token: await assinar(t.agora) })).status, 403);
  assert.equal((await t.pedir("/api/leitura")).status, 200);
});

test("a lista de pedidos aceita cada situação anunciada", async () => {
  const t = preparar();
  await comPedidos(t);
  for (const [situacao, total] of [["enviado", 1], ["pago", 0], ["cancelado", 0], ["devolvido", 0], ["incompleto", 1], ["sem_frete", 0]] as const) {
    assert.equal((await usar(t, "pedidos", { ...PERIODO, situacao })).resposta.dados.pedidos.length, total, situacao);
  }
});
