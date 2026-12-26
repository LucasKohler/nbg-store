import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { tratar } from "../src/index.ts";
import { ErroServico, type Pedido } from "../src/tipos.ts";
import {
  criarAmbiente,
  criarCheckout,
  criarCliente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  requisicaoMeta,
  servirNuvemshop,
  servirNuvemshopMarketing,
  servirTelegram,
} from "./apoio.ts";

const ENV_MARKETING = {
  ENTREGA: "meta",
  META_TOKEN: "token-meta-teste",
  META_APP_SECRET: "segredo-app-teste",
  META_VERIFY_TOKEN: "verify-teste",
  META_PHONE_NUMBER_ID: "123456789",
  AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix,carrinho,avaliacao",
};

type Ambiente = ReturnType<typeof criarAmbiente>;

function dataBrasilia(data: Date): string {
  return new Date(data.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

interface OpcoesPreparar {
  inicio?: string;
  cursor?: string;
  ultimoAlerta?: string | null;
  ultimoCarrinho?: string | null;
  ultimaAvaliacao?: string | null;
}

async function preparar(amb: Ambiente, opcoes: OpcoesPreparar = {}): Promise<void> {
  const agora = amb.ctx.agora();
  const inicio = opcoes.inicio ?? "2026-12-01T00:00:00.000Z";
  const cursor = opcoes.cursor ?? new Date(agora.getTime() - 10 * 60_000).toISOString();
  const ultimoAlerta =
    opcoes.ultimoAlerta === undefined
      ? new Date(agora.getTime() - 5 * 60_000).toISOString()
      : opcoes.ultimoAlerta;
  const ultimoCarrinho =
    opcoes.ultimoCarrinho === undefined
      ? new Date(agora.getTime() - 16 * 60_000).toISOString()
      : opcoes.ultimoCarrinho;
  const ultimaAvaliacao =
    opcoes.ultimaAvaliacao === undefined
      ? dataBrasilia(agora)
      : opcoes.ultimaAvaliacao;
  await definirEstado(amb.banco, "cursor", cursor);
  await definirEstado(amb.banco, "inicio", inicio);
  if (ultimoAlerta !== null) await definirEstado(amb.banco, "ultimo_alerta", ultimoAlerta);
  if (ultimoCarrinho !== null) {
    await definirEstado(amb.banco, "ultimo_carrinho", ultimoCarrinho);
  }
  if (ultimaAvaliacao !== null) {
    await definirEstado(amb.banco, "ultima_avaliacao", ultimaAvaliacao);
  }
}

interface OpcoesAviso {
  chave: string;
  tipo: string;
  pedido?: string;
  origem_id?: string;
  criado_em?: string;
  mudou_em?: string;
  telefone?: string | null;
  situacao?: string;
  tentativas?: number;
  enviado_em?: string | null;
  enviado_por?: string | null;
  custo?: number;
  motivo?: string | null;
}

function inserirAviso(amb: Ambiente, dados: OpcoesAviso): void {
  const origem = dados.origem_id ?? "1";
  const criado = dados.criado_em ?? "2026-12-20T10:00:00.000Z";
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id,
        telefone, wamid, situacao, tentativas, enviado_em, enviado_por, custo, motivo)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?)`,
    dados.chave,
    dados.tipo,
    dados.pedido ?? origem,
    origem,
    criado,
    dados.mudou_em ?? criado,
    dados.telefone ?? null,
    dados.situacao ?? "novo",
    dados.tentativas ?? 0,
    dados.enviado_em ?? null,
    dados.enviado_por ?? null,
    dados.custo ?? 0,
    dados.motivo ?? null,
  );
}

function servirGraph(amb: Ambiente, responder?: (url: URL, init: RequestInit) => unknown) {
  const estado = {
    mensagens: [] as any[],
    marketing: [] as any[],
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    async (url, init, corpo) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      const registro = { url: url.toString(), metodo, caminho: url.pathname, corpo };
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        estado.marketing.push(registro);
      }
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        estado.mensagens.push(registro);
      }
      if (responder) {
        const resposta = await responder(url, init);
        if (resposta !== undefined && resposta !== null) return resposta as any;
      }
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        return {
          json: {
            messages: [{ id: `wamid.mkt-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        return {
          json: {
            messages: [{ id: `wamid.msg-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  return estado;
}

function chamadasNuvemshop(amb: Ambiente) {
  return amb.rede.chamadasEm("api.nuvemshop.com.br");
}

function payloadTexto(waId: string, id: string, texto: string) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "15555555555",
                phone_number_id: ENV_MARKETING.META_PHONE_NUMBER_ID,
              },
              contacts: [{ profile: { name: "Maria" }, wa_id: waId }],
              messages: [
                {
                  from: waId,
                  id,
                  timestamp: "1766232000",
                  type: "text",
                  text: { body: texto },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

test("1. falha em /checkouts não impede aviso de pedido, cursor e leitura de avaliação", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const rastreio = criarPedido({
    id: 9101,
    number: 1101,
    updated_at: "2026-12-20T13:55:00+0000",
    fulfillment_orders: [
      criarEnvio({ id: 701, tracking_info: { code: "BRRE1", url: "" } }),
    ],
  });
  const avaliacao = criarPedido({
    id: 9102,
    number: 1102,
    contact_phone: "21 98888-7777",
    contact_email: "avaliacao@exemplo.com",
    created_at: "2026-12-10T10:00:00+0000",
    paid_at: "2026-12-10T10:05:00+0000",
    updated_at: "2026-12-20T13:00:00+0000",
    fulfillment_orders: [
      criarEnvio({
        id: 702,
        status: "DELIVERED",
        fulfilled_at: "2026-12-15T12:00:00+0000",
        updated_at: "2026-12-15T12:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-15T12:00:00+0000" },
        ],
      }),
    ],
  });
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [rastreio, avaliacao],
    checkouts: [],
    clientes: [],
    falhar: (url) =>
      url.pathname.endsWith("/checkouts") ? { status: 403, texto: "proibido" } : null,
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(
    await lerEstadoBanco(amb.banco, "cursor"),
    "2026-12-20T14:00:00.000Z",
  );
  const avisoRastreio = amb.banco.um<any>(
    "SELECT situacao FROM avisos WHERE chave = 'fo:701:rastreio:BRRE1'",
  );
  assert.equal(avisoRastreio?.situacao, "enviado");
  assert.equal(
    graph.mensagens.filter(
      (m) => m.corpo?.template?.name === "pedido_despachado_rastreio",
    ).length,
    1,
  );
  const consultaAvaliacao = chamadasNuvemshop(amb).find((c) => {
    if (!/\/orders$/.test(c.caminho)) return false;
    const params = new URL(c.url).searchParams;
    return params.get("status") === "any" && params.get("payment_status") === "paid";
  });
  assert.ok(consultaAvaliacao, "a avaliação ainda deve ser lida no ciclo");
  assert.equal(await lerEstadoBanco(amb.banco, "ultima_avaliacao"), "2026-12-20");
});

test("2. envio incerto conta para as 48 h e grava o telefone na trava", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 501,
        created_at: "2026-12-20T11:00:00+0000",
      }),
      criarCheckout({
        id: 502,
        created_at: "2026-12-20T11:10:00+0000",
      }),
    ],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  let chamadasMarketing = 0;
  const graph = servirGraph(amb, (url, init) => {
    if (
      (init.method ?? "GET") === "POST" &&
      url.pathname.endsWith("/marketing_messages")
    ) {
      chamadasMarketing++;
      if (chamadasMarketing === 1) {
        const erro = new Error("tempo esgotado");
        erro.name = "TimeoutError";
        throw erro;
      }
    }
    return null;
  });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  const primeiro = amb.banco.um<any>(
    "SELECT situacao, telefone, custo FROM avisos WHERE chave = 'checkout:501'",
  );
  assert.equal(primeiro?.situacao, "incerto");
  assert.equal(primeiro?.telefone, "5521999998888");
  assert.ok(Number(primeiro?.custo) > 0);
  const segundo = amb.banco.um<any>(
    "SELECT situacao FROM avisos WHERE chave = 'checkout:502'",
  );
  assert.equal(segundo?.situacao, "descartado");
});

test("3. fora de 8h às 21h carrinho pendente não relê checkout e não bloqueia alerta", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-21T02:00:00Z",
  });
  await preparar(amb, {
    ultimoCarrinho: "2026-12-21T01:55:00.000Z",
    ultimaAvaliacao: "2026-12-20",
  });
  for (let i = 0; i < 40; i++) {
    const id = 500 + i;
    inserirAviso(amb, {
      chave: `checkout:${id}`,
      tipo: "carrinho",
      pedido: String(id),
      origem_id: String(id),
      criado_em: new Date(Date.parse("2026-12-21T01:00:00Z") + i * 1000).toISOString(),
      telefone: "5521999998888",
    });
  }
  const alerta = criarPedido({
    id: 9500,
    number: 3000,
    created_at: "2026-12-12T09:00:00+0000",
    paid_at: "2026-12-12T10:00:00+0000",
    updated_at: "2026-12-20T20:00:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  inserirAviso(amb, {
    chave: "pedido:9500:alerta48h",
    tipo: "alerta48h",
    pedido: "3000",
    origem_id: "9500",
    criado_em: "2026-12-21T01:30:00.000Z",
    telefone: "5521999998888",
  });
  servirNuvemshop(amb.rede, { pedidos: [], porId: { "9500": alerta } });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  await rodarCiclo(amb.ctx);

  const releituras = chamadasNuvemshop(amb).filter((c) =>
    /\/checkouts\/[^/]+$/.test(c.caminho),
  );
  assert.equal(releituras.length, 0);
  const cartao = telegram.enviados.find(
    (m) => m.reply_markup && /#3000/.test(String(m.text)),
  );
  assert.ok(cartao, "o cartão do alerta de 7 dias deve sair");
  assert.match(String(cartao.text), /Alerta 7 dias/);
  assert.equal(graph.mensagens.length, 0);
});

test("4. avisos de pedido têm prioridade sobre carrinho e avaliação na entrega", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    ultimoCarrinho: "2026-12-20T14:00:00.000Z",
    ultimaAvaliacao: "2026-12-20",
  });
  const checkoutPorId: Record<string, any> = {};
  const clientes: any[] = [];
  for (let i = 0; i < 12; i++) {
    const id = 600 + i;
    const email = `cliente${i}@exemplo.com`;
    const telefone = `21 97${1000000 + i}`;
    const checkout = criarCheckout({
      id,
      contact_email: email,
      contact_phone: telefone,
      created_at: "2026-12-20T13:30:00+0000",
    });
    checkoutPorId[String(id)] = checkout;
    clientes.push(criarCliente({ id, email, phone: telefone, accepts_marketing: true }));
    inserirAviso(amb, {
      chave: `checkout:${id}`,
      tipo: "carrinho",
      pedido: String(id),
      origem_id: String(id),
      criado_em: new Date(Date.parse("2026-12-20T13:00:00Z") + i * 1000).toISOString(),
      telefone: "5521999998888",
    });
  }
  const porId: Record<string, Pedido | null> = {};
  for (let i = 0; i < 3; i++) {
    const id = 9300 + i;
    const numero = 4000 + i;
    const envioId = 7300 + i;
    const codigo = `PR${i}`;
    porId[String(id)] = criarPedido({
      id,
      number: numero,
      contact_phone: "21 99999-8888",
      updated_at: "2026-12-20T13:00:00+0000",
      fulfillment_orders: [
        criarEnvio({
          id: envioId,
          tracking_info: { code: codigo, url: "" },
        }),
      ],
    });
    inserirAviso(amb, {
      chave: `fo:${envioId}:rastreio:${codigo}`,
      tipo: "rastreio",
      pedido: String(numero),
      origem_id: String(id),
      criado_em: new Date(Date.parse("2026-12-20T13:10:00Z") + i * 1000).toISOString(),
      telefone: "5521999998888",
    });
  }
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [],
    porId,
    checkouts: [],
    checkoutPorId,
    clientes,
  });
  servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const rastreios = amb.banco.todos<any>(
    "SELECT situacao FROM avisos WHERE tipo = 'rastreio'",
  );
  assert.equal(rastreios.length, 3);
  assert.equal(rastreios.filter((r) => r.situacao === "enviado").length, 3);
});

test("5. confirmação do SAIR respeita ENTREGA e grava a saída em todos os modos", async () => {
  async function executarSaida(
    extra: Record<string, string>,
    waId: string,
    id: string,
  ) {
    const env = { ...ENV_MARKETING, ...extra };
    const amb = criarAmbiente({ env });
    servirTelegram(amb.rede);
    const graph = servirGraph(amb);
    const resposta = await tratar(
      requisicaoMeta(payloadTexto(waId, id, "SAIR"), ENV_MARKETING.META_APP_SECRET),
      amb.ctx,
    );
    return { amb, graph, resposta };
  }

  const cartao = await executarSaida({ ENTREGA: "cartao" }, "5521999998888", "wamid.s1");
  assert.equal(cartao.graph.mensagens.length, 0);
  assert.ok(
    cartao.amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );

  const testeFora = await executarSaida(
    { ENTREGA: "teste", TESTE_TELEFONES: "21 99999-7777" },
    "5521999998888",
    "wamid.s2",
  );
  assert.equal(testeFora.graph.mensagens.length, 0);
  assert.ok(
    testeFora.amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );

  const testeDentro = await executarSaida(
    { ENTREGA: "teste", TESTE_TELEFONES: "21 99999-7777" },
    "5521999997777",
    "wamid.s3",
  );
  assert.equal(testeDentro.graph.mensagens.length, 1);
  assert.ok(
    testeDentro.amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999997777'",
    )?.saiu_em,
  );

  const meta = await executarSaida({}, "5521999998888", "wamid.s4");
  assert.equal(meta.graph.mensagens.length, 1);
  assert.ok(
    meta.amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );
});

test("6. carrinho sem nome de produto válido é descartado sem envio", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 700,
        contact_email: "vazio@exemplo.com",
        contact_phone: "21 970000001",
        products: [],
      }),
      criarCheckout({
        id: 701,
        contact_email: "branco@exemplo.com",
        contact_phone: "21 970000002",
        products: [{ name: "   " }, { name: null }],
      }),
    ],
    clientes: [
      criarCliente({ email: "vazio@exemplo.com", accepts_marketing: true }),
      criarCliente({ email: "branco@exemplo.com", accepts_marketing: true }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  for (const chave of ["checkout:700", "checkout:701"]) {
    const linha = amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = ?",
      chave,
    );
    assert.equal(linha?.situacao, "descartado");
  }
});

test("7. erro de limite antes das entregas conta como erro e avisa o grupo", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const telegram = servirTelegram(amb.rede);
  servirNuvemshop(amb.rede, { pedidos: [] });

  const prepareOriginal = amb.banco.prepare.bind(amb.banco);
  let falharLeituraEstado = true;
  amb.banco.prepare = ((sql: string) => {
    if (falharLeituraEstado && /SELECT valor FROM estado/.test(sql)) {
      falharLeituraEstado = false;
      throw new ErroServico("limite", "limite");
    }
    return prepareOriginal(sql);
  }) as typeof amb.banco.prepare;

  for (let i = 0; i < 3; i++) {
    falharLeituraEstado = true;
    await rodarCiclo(amb.ctx);
  }

  assert.equal(await lerEstadoBanco(amb.banco, "erros_seguidos"), "3");
  assert.ok(
    telegram.enviados.some((m) => /falhou 3 ciclos seguidos/.test(String(m.text))),
    "o aviso de erro deve conseguir sair",
  );
});
