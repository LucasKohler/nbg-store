import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { avisosDoPedido } from "../src/avisos.ts";
import { lerAvaliacoesDoCiclo } from "../src/marketing.ts";
import type { Envio, Pedido } from "../src/tipos.ts";
import {
  criarAmbiente,
  criarCheckout,
  criarCliente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  servirNuvemshop,
  servirNuvemshopMarketing,
  servirTelegram,
  type Chamada,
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
  const inicio = opcoes.inicio ?? "2026-12-19T00:00:00.000Z";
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

function chamadasNuvemshop(amb: Ambiente): Chamada[] {
  return amb.rede.chamadasEm("api.nuvemshop.com.br");
}

function chamadasDetalhePedido(amb: Ambiente): Chamada[] {
  return chamadasNuvemshop(amb).filter((c) => /\/orders\/[^/]+$/.test(c.caminho));
}

function servirGraph(amb: Ambiente) {
  const estado = {
    mensagens: [] as any[],
    marketing: [] as any[],
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init, corpo) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      const registro = { url: url.toString(), metodo, caminho: url.pathname, corpo };
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        estado.marketing.push(registro);
        return {
          json: {
            messages: [{ id: `wamid.mkt-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        estado.mensagens.push(registro);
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

/** Envio no formato da LISTA real: sem updated_at, fulfilled_at nem status_history. */
function envioLista(parcial: Partial<Envio> = {}): Envio {
  return {
    id: 701,
    status: "DISPATCHED",
    shipping: {
      type: "ship",
      carrier: { name: "Correios" },
      option: { name: "PAC" },
    },
    tracking_info: {
      code: "BR123456789",
      url: "https://rastreio.exemplo/BR123456789",
    },
    ...parcial,
  };
}

function pedidoListaAvaliacao(
  id: number,
  updatedAt: string,
  extra: Partial<Pedido> = {},
): Pedido {
  return criarPedido({
    id,
    number: 5000 + id,
    status: "open",
    payment_status: "paid",
    origin: "store",
    channel: "not-provided",
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    created_at: "2026-12-01T10:00:00+0000",
    paid_at: "2026-12-01T10:05:00+0000",
    updated_at: updatedAt,
    fulfillment_orders: [],
    fulfillments: [
      envioLista({
        id: id * 10,
        status: "DELIVERED",
        tracking_info: null,
      }),
    ],
    ...extra,
  });
}

function pedidoDetalheAvaliacao(
  id: number,
  entregueEm: string | null,
  extra: Partial<Pedido> = {},
): Pedido {
  return criarPedido({
    id,
    number: 5000 + id,
    status: "open",
    payment_status: "paid",
    origin: "store",
    channel: "not-provided",
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    created_at: "2026-12-01T10:00:00+0000",
    paid_at: "2026-12-01T10:05:00+0000",
    updated_at: "2026-12-20T12:00:00+0000",
    fulfillment_orders: [],
    fulfillments: [
      criarEnvio({
        id: id * 10,
        status: "DELIVERED",
        fulfilled_at: entregueEm,
        updated_at: entregueEm,
        status_history: entregueEm
          ? [{ to_status: "DELIVERED", happened_at: entregueEm }]
          : null,
        tracking_info: null,
      }),
    ],
    ...extra,
  });
}

test("1. fields sem fulfillment_orders: ciclo completa, cria rastreio, avança cursor e zera erros", async () => {
  const amb = criarAmbiente();
  await preparar(amb);
  await definirEstado(amb.banco, "erros_seguidos", "2");
  const pedido = criarPedido({
    id: 9001,
    number: 1042,
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [],
    fulfillments: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, {
    pedidos: [pedido],
    falhar: (url) => {
      if (!/\/orders(?:\/[^/]+)?$/.test(url.pathname)) return null;
      const fields = (url.searchParams.get("fields") ?? "").split(",");
      if (fields.includes("fulfillment_orders")) {
        return {
          status: 404,
          texto: JSON.stringify({
            description: "Invalid fields for this resource: fulfillment_orders",
          }),
        };
      }
      return null;
    },
  });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const consultasLista = chamadasNuvemshop(amb).filter((c) => /\/orders$/.test(c.caminho));
  assert.ok(consultasLista.length >= 1);
  for (const consulta of consultasLista) {
    const url = new URL(consulta.url);
    const fields = (url.searchParams.get("fields") ?? "").split(",");
    assert.ok(fields.includes("fulfillments"), "fields deve manter fulfillments");
    assert.equal(
      fields.includes("fulfillment_orders"),
      false,
      "fields não pode pedir fulfillment_orders",
    );
    assert.equal(url.searchParams.get("aggregates"), "fulfillment_orders");
  }

  const linhas = amb.banco.todos<any>(
    "SELECT chave, situacao, mensagem_id FROM avisos WHERE chave = 'fo:701:rastreio:BR123456789'",
  );
  assert.equal(linhas.length, 1, "deve criar a linha do rastreio");
  assert.notEqual(linhas[0].situacao, "descartado");
  assert.ok(linhas[0].mensagem_id, "deve criar o cartão do rastreio");
  assert.equal(
    await lerEstadoBanco(amb.banco, "cursor"),
    "2026-12-20T12:00:00.000Z",
  );
  assert.equal(await lerEstadoBanco(amb.banco, "erros_seguidos"), "0");
  assert.ok(telegram.enviados.length >= 1);
});

test("2a. origem store e mobile em pedidos; outras origens, null e outro canal ficam fora", () => {
  const amb = criarAmbiente();
  const config = amb.config;
  const agora = amb.ctx.agora();
  const comOrigem = (origin: string | null, channel: string | null) =>
    criarPedido({
      origin,
      channel,
      fulfillment_orders: [],
      fulfillments: [criarEnvio()],
    });

  assert.equal(avisosDoPedido(comOrigem("store", "not-provided"), config, agora).length, 1);
  assert.equal(avisosDoPedido(comOrigem("mobile", "not-provided"), config, agora).length, 1);
  for (const [origin, channel] of [
    ["shopee", "not-provided"],
    ["mobile", "marketplace"],
    ["store", "mobile"],
    ["store", null],
    [null, "not-provided"],
    [null, null],
  ] as (string | null)[][]) {
    assert.equal(
      avisosDoPedido(comOrigem(origin, channel), config, agora).length,
      0,
      `origem=${String(origin)} canal=${String(channel)} deve ficar fora`,
    );
  }
});

test("2b. marketing aceita pedido mobile com canal not-provided e rejeita o resto", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  const comDataNaLista = (id: number, extra: Partial<Pedido>) =>
    pedidoListaAvaliacao(id, "2026-12-20T10:00:00+0000", {
      ...extra,
      fulfillments: [
        criarEnvio({
          id: id * 10,
          status: "DELIVERED",
          fulfilled_at: "2026-12-14T12:00:00+0000",
          updated_at: "2026-12-14T12:00:00+0000",
          status_history: [
            { to_status: "DELIVERED", happened_at: "2026-12-14T12:00:00+0000" },
          ],
          tracking_info: null,
        }),
      ],
    });
  const pedidos = [
    comDataNaLista(201, { origin: "mobile", channel: "not-provided" }),
    comDataNaLista(202, { origin: "shopee", channel: "not-provided" }),
    comDataNaLista(203, { origin: "mobile", channel: "marketplace" }),
    comDataNaLista(204, { origin: "store", channel: null }),
  ];
  servirNuvemshopMarketing(amb.rede, { pedidos, checkouts: [], clientes: [] });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-01T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 45,
  );

  const chaves = amb.banco
    .todos<{ chave: string }>("SELECT chave FROM avisos WHERE tipo = 'avaliacao' ORDER BY chave")
    .map((l) => l.chave);
  assert.deepEqual(chaves, ["pedido:201:avaliacao"]);
});

test("2c. checkout com storefront mobile é aceito na linha e no envio; outro storefront fica fora", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const mobile = criarCheckout({
    id: 7001,
    storefront: "mobile",
    contact_email: "mobile@exemplo.com",
    contact_phone: "21 99999-8888",
  });
  const outro = criarCheckout({
    id: 7002,
    storefront: "meli",
    contact_email: "outro@exemplo.com",
    contact_phone: "21 88888-7777",
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [mobile, outro],
    clientes: [
      criarCliente({ email: "mobile@exemplo.com", accepts_marketing: true }),
      criarCliente({ email: "outro@exemplo.com", accepts_marketing: true }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.marketing[0].corpo.to, "5521999998888");
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:7001'")
      ?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:7002'"),
    null,
  );
});

test("3a. despacho antigo no detalhe é descartado sem cartão para rastreio, motoboy e retirada", async () => {
  const amb = criarAmbiente({
    env: { ...ENV_MARKETING, ENTREGA: "cartao" },
  });
  await preparar(amb, { inicio: "2026-12-19T12:00:00.000Z" });
  const base = (id: number, envio: Envio) =>
    criarPedido({
      id,
      number: id,
      updated_at: "2026-12-20T11:55:00+0000",
      fulfillment_orders: [],
      fulfillments: [envio],
    });
  const lista = [
    base(9101, envioLista({ id: 811, tracking_info: { code: "BRANTIGO1", url: "" } })),
    base(
      9102,
      envioLista({
        id: 812,
        shipping: {
          type: "ship",
          carrier: { name: "Lalamove" },
          option: { name: "Lalamove - Motoboy" },
        },
        tracking_info: null,
      }),
    ),
    base(
      9103,
      envioLista({
        id: 813,
        status: "READY_FOR_PICKUP",
        shipping: { type: "pickup", carrier: null, option: { name: "Retirada" } },
        tracking_info: null,
      }),
    ),
  ];
  const detalhe = (pedido: Pedido, envio: Envio) => {
    const antigo = "2026-12-19T10:00:00+0000";
    const status = String(envio.status ?? "").toUpperCase();
    return {
      ...pedido,
      fulfillments: [
        criarEnvio({
          ...envio,
          fulfilled_at: antigo,
          updated_at: antigo,
          status_history: [{ to_status: status, happened_at: antigo }],
        }),
      ],
    };
  };
  const porId = {
    "9101": detalhe(lista[0], lista[0].fulfillments![0]),
    "9102": detalhe(lista[1], lista[1].fulfillments![0]),
    "9103": detalhe(lista[2], lista[2].fulfillments![0]),
  };
  servirNuvemshop(amb.rede, { pedidos: lista, porId });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const linhas = amb.banco.todos<any>(
    `SELECT chave, situacao FROM avisos
     WHERE chave IN ('fo:811:rastreio:BRANTIGO1', 'fo:812:motoboy', 'fo:813:retirada')
     ORDER BY chave`,
  );
  assert.equal(linhas.length, 3);
  for (const linha of linhas) {
    assert.equal(
      linha.situacao,
      "descartado",
      `aviso antigo ${linha.chave} deve ser descartado`,
    );
  }
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  assert.equal(chamadasDetalhePedido(amb).length, 3, "uma releitura por aviso, sem chamada extra");
});

test("3b. despacho antigo é descartado sem enviar em Meta; data ausente no detalhe segue", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T12:00:00Z",
  });
  await preparar(amb, { inicio: "2026-12-19T12:00:00.000Z" });
  const listaAntigo = criarPedido({
    id: 9201,
    number: 1201,
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [],
    fulfillments: [
      envioLista({
        id: 821,
        tracking_info: { code: "BRMETAANTIGO", url: "" },
      }),
    ],
  });
  const listaSemData = criarPedido({
    id: 9202,
    number: 1202,
    contact_phone: "21 88888-7777",
    updated_at: "2026-12-20T11:56:00+0000",
    fulfillment_orders: [],
    fulfillments: [
      envioLista({
        id: 822,
        tracking_info: { code: "BRMETASEMDATA", url: "" },
      }),
    ],
  });
  const antigo = "2026-12-19T10:00:00+0000";
  const porId = {
    "9201": {
      ...listaAntigo,
      fulfillments: [
        criarEnvio({
          id: 821,
          status: "DISPATCHED",
          tracking_info: { code: "BRMETAANTIGO", url: "" },
          fulfilled_at: antigo,
          updated_at: antigo,
          status_history: [{ to_status: "DISPATCHED", happened_at: antigo }],
        }),
      ],
    },
    "9202": {
      ...listaSemData,
      fulfillments: [
        criarEnvio({
          id: 822,
          status: "DISPATCHED",
          tracking_info: { code: "BRMETASEMDATA", url: "" },
          fulfilled_at: null,
          updated_at: null,
          status_history: null,
        }),
      ],
    },
  };
  servirNuvemshop(amb.rede, { pedidos: [listaAntigo, listaSemData], porId });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'fo:821:rastreio:BRMETAANTIGO'",
    )?.situacao,
    "descartado",
  );
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'fo:822:rastreio:BRMETASEMDATA'",
    )?.situacao,
    "enviado",
  );
  assert.equal(graph.mensagens.length, 1);
  assert.equal(
    graph.mensagens[0].corpo?.template?.name,
    "pedido_despachado_rastreio",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  assert.equal(chamadasDetalhePedido(amb).length, 2);
});

test("4a. avaliação sem data na lista: 6 dias gera; 2, 10 e antes do início não", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  const pedidos = [
    pedidoListaAvaliacao(101, "2026-12-20T10:04:00+0000"),
    pedidoListaAvaliacao(102, "2026-12-20T10:03:00+0000"),
    pedidoListaAvaliacao(103, "2026-12-20T10:02:00+0000"),
    pedidoListaAvaliacao(104, "2026-12-20T10:01:00+0000"),
  ];
  const porId = {
    "101": pedidoDetalheAvaliacao(101, "2026-12-14T12:00:00+0000"),
    "102": pedidoDetalheAvaliacao(102, "2026-12-18T12:00:00+0000"),
    "103": pedidoDetalheAvaliacao(103, "2026-12-10T12:00:00+0000"),
    "104": pedidoDetalheAvaliacao(104, "2026-12-13T12:00:00+0000"),
  };
  servirNuvemshopMarketing(amb.rede, { pedidos, porId, checkouts: [], clientes: [] });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-14T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 45,
  );

  const chaves = amb.banco
    .todos<{ chave: string }>("SELECT chave FROM avisos WHERE tipo = 'avaliacao' ORDER BY chave")
    .map((l) => l.chave);
  assert.deepEqual(chaves, ["pedido:101:avaliacao"]);
  assert.equal(chamadasDetalhePedido(amb).length, 4);
});

test("4b. avaliação sem data na lista: 25 candidatos fazem no máximo 20 leituras, do updated_at mais antigo", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  const pedidos: Pedido[] = [];
  const porId: Record<string, Pedido> = {};
  for (let i = 0; i < 25; i++) {
    const id = 200 + i;
    const updatedAt = new Date(
      Date.parse("2026-12-20T10:00:00Z") + i * 60_000,
    ).toISOString();
    pedidos.push(pedidoListaAvaliacao(id, updatedAt));
    porId[String(id)] = pedidoDetalheAvaliacao(id, "2026-12-14T12:00:00+0000");
  }
  pedidos.reverse();
  servirNuvemshopMarketing(amb.rede, { pedidos, porId, checkouts: [], clientes: [] });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-01T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 100,
  );

  const detalhes = chamadasDetalhePedido(amb);
  assert.equal(detalhes.length, 20);
  const idsLidos = detalhes.map((c) => c.caminho.split("/").pop());
  assert.deepEqual(
    idsLidos,
    Array.from({ length: 20 }, (_, i) => String(200 + i)),
  );
  const total = amb.banco.um<{ total: number }>(
    "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'avaliacao'",
  )?.total;
  assert.equal(total, 20);
});

test("4c. avaliação com linha existente não relê o detalhe", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
     VALUES (?, 'avaliacao', ?, ?, ?, ?, 'novo', 0, 0)`,
    "pedido:301:avaliacao",
    "5301",
    "301",
    "2026-12-19T12:00:00.000Z",
    "2026-12-19T12:00:00.000Z",
  );
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedidoListaAvaliacao(301, "2026-12-20T10:00:00+0000")],
    porId: {
      "301": pedidoDetalheAvaliacao(301, "2026-12-14T12:00:00+0000"),
    },
    checkouts: [],
    clientes: [],
  });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-01T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 45,
  );

  assert.equal(chamadasDetalhePedido(amb).length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'pedido:301:avaliacao'")
      ?.situacao,
    "novo",
  );
});

test("4d. detalhe com 500 registra só etapa e status e não impede o próximo", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  const pedidos = [
    pedidoListaAvaliacao(401, "2026-12-20T10:01:00+0000"),
    pedidoListaAvaliacao(402, "2026-12-20T10:02:00+0000"),
  ];
  const porId = {
    "401": pedidoDetalheAvaliacao(401, "2026-12-14T12:00:00+0000"),
    "402": pedidoDetalheAvaliacao(402, "2026-12-14T12:00:00+0000"),
  };
  servirNuvemshopMarketing(amb.rede, {
    pedidos,
    porId,
    checkouts: [],
    clientes: [],
    falhar: (url) =>
      /\/orders\/401$/.test(url.pathname)
        ? { status: 500, texto: "erro interno" }
        : null,
  });

  const registrado: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    registrado.push(args.map((a) => String(a)).join(" "));
  };
  try {
    await lerAvaliacoesDoCiclo(
      amb.ctx,
      new Date("2026-12-01T00:00:00Z"),
      new Date("2026-12-20T14:00:00Z"),
      () => 45,
    );
  } finally {
    console.error = original;
  }

  assert.equal(
    amb.banco.um<any>("SELECT chave FROM avisos WHERE chave = 'pedido:401:avaliacao'"),
    null,
  );
  assert.ok(
    amb.banco.um<any>("SELECT chave FROM avisos WHERE chave = 'pedido:402:avaliacao'"),
  );
  const texto = registrado.join("\n");
  assert.match(texto, /etapa=avaliacoes status=500/);
  assert.doesNotMatch(texto, /5521999998888|Maria|token-nuvem/i);
});

test("4e. avaliação para de ler detalhes quando restam menos de 15 chamadas no ciclo", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedidoListaAvaliacao(501, "2026-12-20T10:00:00+0000")],
    porId: {
      "501": pedidoDetalheAvaliacao(501, "2026-12-14T12:00:00+0000"),
    },
    checkouts: [],
    clientes: [],
  });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-01T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 14,
  );

  assert.equal(chamadasDetalhePedido(amb).length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT chave FROM avisos WHERE chave = 'pedido:501:avaliacao'"),
    null,
  );
});

test("4f. avaliação com data na lista continua gerando sem ler o detalhe", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await definirEstado(amb.banco, "ultima_avaliacao", "2026-12-19");
  const pedido = pedidoListaAvaliacao(601, "2026-12-20T10:00:00+0000", {
    fulfillments: [
      criarEnvio({
        id: 6010,
        status: "DELIVERED",
        fulfilled_at: "2026-12-14T12:00:00+0000",
        updated_at: "2026-12-14T12:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-14T12:00:00+0000" },
        ],
        tracking_info: null,
      }),
    ],
  });
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [],
  });

  await lerAvaliacoesDoCiclo(
    amb.ctx,
    new Date("2026-12-01T00:00:00Z"),
    new Date("2026-12-20T14:00:00Z"),
    () => 45,
  );

  assert.ok(
    amb.banco.um<any>("SELECT chave FROM avisos WHERE chave = 'pedido:601:avaliacao'"),
  );
  assert.equal(chamadasDetalhePedido(amb).length, 0);
});
