import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { mandarResumo } from "../src/resumo.ts";
import { tratar } from "../src/index.ts";
import { montarModelo } from "../src/meta.ts";
import type { Pedido } from "../src/tipos.ts";
import {
  criarAmbiente,
  criarCheckout,
  criarCliente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  requisicaoMeta,
  requisicaoTelegram,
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

const TEXTO_SAIDA =
  "Pronto! Você não vai mais receber ofertas da NBG Store. Os avisos dos seus pedidos continuam chegando por aqui.";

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
  if (ultimoAlerta !== null) {
    await definirEstado(amb.banco, "ultimo_alerta", ultimoAlerta);
  }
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
  mensagem_id?: number | null;
  telefone?: string | null;
  wamid?: string | null;
  situacao?: string;
  tentativas?: number;
  enviado_em?: string | null;
  enviado_por?: string | null;
  custo?: number;
  recuperado?: string | null;
  motivo?: string | null;
}

function inserirAviso(amb: Ambiente, dados: OpcoesAviso): void {
  const origem = dados.origem_id ?? "1";
  const criado = dados.criado_em ?? "2026-12-20T10:00:00.000Z";
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id,
        telefone, wamid, situacao, tentativas, enviado_em, enviado_por, custo,
        recuperado, motivo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    dados.chave,
    dados.tipo,
    dados.pedido ?? origem,
    origem,
    criado,
    dados.mudou_em ?? criado,
    dados.mensagem_id ?? null,
    dados.telefone ?? null,
    dados.wamid ?? null,
    dados.situacao ?? "novo",
    dados.tentativas ?? 0,
    dados.enviado_em ?? null,
    dados.enviado_por ?? null,
    dados.custo ?? 0,
    dados.recuperado ?? null,
    dados.motivo ?? null,
  );
}

type ResponderGraph = (
  url: URL,
  init: RequestInit,
  corpo: any,
  chamada: any,
) =>
  | { status?: number; json?: unknown; texto?: string }
  | Response
  | null
  | undefined
  | Promise<{ status?: number; json?: unknown; texto?: string } | Response | null | undefined>;

function servirGraph(amb: Ambiente, responder?: ResponderGraph) {
  const estado = {
    chamadas: [] as any[],
    mensagens: [] as any[],
    marketing: [] as any[],
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    async (url, init, corpo, chamada) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      const registro = {
        url: url.toString(),
        metodo,
        caminho: url.pathname,
        corpo,
        cabecalhos: chamada.cabecalhos,
      };
      estado.chamadas.push(registro);
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        estado.marketing.push(registro);
      }
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        estado.mensagens.push(registro);
      }
      if (responder) {
        const resposta = await responder(url, init, corpo, registro);
        if (resposta !== undefined && resposta !== null) return resposta;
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
      if (metodo === "POST" && url.pathname.endsWith("/media")) {
        return { json: { id: `media-${++estado.sequencia}` } };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  return estado;
}

function chamadasNuvemshop(amb: Ambiente): Chamada[] {
  return amb.rede.chamadasEm("api.nuvemshop.com.br");
}

function listaCheckoutsChamadas(amb: Ambiente): Chamada[] {
  return chamadasNuvemshop(amb).filter((c) => /\/checkouts$/.test(c.caminho));
}

function componenteBody(corpo: any): any {
  const componentes = corpo?.template?.components ?? [];
  return componentes.find((c: any) => c.type === "body");
}

function parametrosBody(corpo: any): string[] {
  const body = componenteBody(corpo);
  return (body?.parameters ?? []).map((p: any) => String(p.text ?? ""));
}

async function cicloCarrinho(
  checkout: ReturnType<typeof criarCheckout>,
  checkoutPorId?: Record<string, ReturnType<typeof criarCheckout> | null>,
) {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    checkoutPorId,
    clientes: [
      criarCliente({
        email: checkout.contact_email ?? "maria@exemplo.com",
        accepts_marketing: true,
      }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);
  await rodarCiclo(amb.ctx);
  return { amb, graph };
}

function corpoConfirmacaoSaida(corpo: any): string {
  return String(corpo?.text?.body ?? "");
}

function payloadMensagem(
  mensagens: any[],
  contatos?: any[],
  phoneNumberId = ENV_MARKETING.META_PHONE_NUMBER_ID,
) {
  const listaContatos =
    contatos ??
    mensagens.map((m) => ({
      profile: { name: "Maria" },
      wa_id: String(m?.from ?? ""),
    }));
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
                phone_number_id: phoneNumberId,
              },
              contacts: listaContatos,
              messages: mensagens,
            },
          },
        ],
      },
    ],
  };
}

function payloadStatus(statuses: any[], phoneNumberId = ENV_MARKETING.META_PHONE_NUMBER_ID) {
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
                phone_number_id: phoneNumberId,
              },
              statuses,
            },
          },
        ],
      },
    ],
  };
}

function postarMeta(amb: Ambiente, payload: unknown): Promise<Response> {
  return tratar(requisicaoMeta(payload, ENV_MARKETING.META_APP_SECRET), amb.ctx);
}

function mensagemTexto(waId: string, id: string, body: string, nome = "Maria") {
  return {
    from: waId,
    id,
    timestamp: "1766232000",
    type: "text",
    text: { body },
    contato: { profile: { name: nome }, wa_id: waId },
  };
}

function mensagemParaPayload(mensagem: ReturnType<typeof mensagemTexto>) {
  const { contato, ...resto } = mensagem as any;
  return { mensagem: resto, contato };
}

function pedidoEntregue(
  entregueEm: string,
  parcial: Partial<Pedido> = {},
): Pedido {
  const envios = parcial.fulfillment_orders ?? [
    criarEnvio({
      id: 701,
      status: "DELIVERED",
      fulfilled_at: entregueEm,
      updated_at: entregueEm,
      status_history: [{ to_status: "DELIVERED", happened_at: entregueEm }],
      tracking_info: null,
    }),
  ];
  return criarPedido({
    id: 9001,
    number: 1042,
    contact_name: "Maria Silva",
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-10T10:00:00+0000",
    paid_at: "2026-12-10T10:05:00+0000",
    cancelled_at: null,
    updated_at: "2026-12-20T13:00:00+0000",
    fulfillment_orders: envios,
    fulfillments: [],
    ...parcial,
  });
}

test("carrinho: lê checkouts, relê checkout, cliente e pedidos, envia marketing e grava custo", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkout = criarCheckout({
    id: 5001,
    contact_email: "Maria@Exemplo.com",
    abandoned_checkout_url: "https://nbgstore.com.br/checkouts/abc?x=1",
    products: [
      { name: "Oversized X", quantity: 1 },
      { name: "Moletom Y", quantity: 1 },
      { name: "Boné Z", quantity: 1 },
    ],
  });
  const cliente = criarCliente({ email: "maria@exemplo.com", accepts_marketing: true });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    clientes: [cliente],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const listas = listaCheckoutsChamadas(amb);
  assert.ok(listas.length >= 1, "deve ler GET /checkouts");
  const primeira = new URL(listas[0].url);
  assert.equal(primeira.searchParams.get("per_page"), "50");
  assert.equal(primeira.searchParams.get("page"), "1");
  assert.equal(primeira.searchParams.has("since_id"), false);
  const fields = (primeira.searchParams.get("fields") ?? "").split(",");
  for (const campo of [
    "id",
    "storefront",
    "contact_name",
    "contact_phone",
    "contact_email",
    "abandoned_checkout_url",
    "created_at",
    "completed_at",
    "products",
  ]) {
    assert.ok(fields.includes(campo), `fields deve incluir ${campo}`);
  }

  const detalhe = chamadasNuvemshop(amb).find((c) => /\/checkouts\/5001$/.test(c.caminho));
  assert.ok(detalhe, "deve reler GET /checkouts/{id} antes de enviar");
  assert.equal(detalhe.metodo, "GET");

  const clientes = chamadasNuvemshop(amb).filter((c) => /\/customers$/.test(c.caminho));
  assert.ok(clientes.length >= 1, "deve consultar GET /customers");
  const clienteUrl = new URL(clientes[0].url);
  assert.equal(
    (clienteUrl.searchParams.get("email") ?? "").toLowerCase(),
    "maria@exemplo.com",
  );
  const fieldsCliente = (clienteUrl.searchParams.get("fields") ?? "").split(",");
  for (const campo of ["id", "email", "phone", "accepts_marketing"]) {
    assert.ok(fieldsCliente.includes(campo), `fields de customers deve incluir ${campo}`);
  }

  const pedidoPosterior = chamadasNuvemshop(amb).find((c) => {
    if (!/\/orders$/.test(c.caminho)) return false;
    const params = new URL(c.url).searchParams;
    return params.has("q") && params.has("created_at_min");
  });
  assert.ok(pedidoPosterior, "deve consultar GET /orders com created_at_min e q");
  const paramsPedido = new URL(pedidoPosterior.url).searchParams;
  assert.equal((paramsPedido.get("q") ?? "").toLowerCase(), "maria@exemplo.com");
  assert.ok(paramsPedido.get("created_at_min"));

  assert.equal(graph.marketing.length, 1);
  const envio = graph.marketing[0];
  assert.equal(envio.caminho, `/v27.0/${ENV_MARKETING.META_PHONE_NUMBER_ID}/marketing_messages`);
  assert.equal(envio.corpo.messaging_product, "whatsapp");
  assert.equal(envio.corpo.recipient_type, "individual");
  assert.equal(envio.corpo.to, "5521999998888");
  assert.equal(envio.corpo.type, "template");
  assert.equal(envio.corpo.template.name, "carrinho_abandonado_combo");
  assert.deepEqual(envio.corpo.template.language, { code: "pt_BR" });
  assert.deepEqual(parametrosBody(envio.corpo), [
    "Maria",
    "Oversized X e mais 2",
  ]);

  const botoes = (envio.corpo.template.components ?? []).filter(
    (c: any) => c.type === "button",
  );
  const botaoUrl = botoes.find((c: any) => String(c.index) === "0");
  assert.ok(botaoUrl, "deve ter botão url no índice 0");
  assert.equal(botaoUrl.sub_type, "url");
  assert.equal(botaoUrl.parameters?.[0]?.text, "checkouts/abc?x=1");
  const botaoSair = botoes.find((c: any) => String(c.index) === "1");
  assert.ok(botaoSair, "deve ter botão quick_reply no índice 1");
  assert.equal(botaoSair.sub_type, "quick_reply");
  const parametroSair =
    botaoSair.parameters?.find((p: any) => p.payload !== undefined) ??
    botaoSair.parameters?.[0];
  assert.equal(parametroSair?.payload ?? parametroSair?.text, "SAIR");

  const aviso = amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:5001'");
  assert.ok(aviso);
  assert.equal(aviso.tipo, "carrinho");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.telefone, "5521999998888");
  assert.ok(Math.abs(Number(aviso.custo) - 0.3217) < 1e-6);
  assert.ok(aviso.enviado_em);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  assert.equal(
    await lerEstadoBanco(amb.banco, "ultimo_carrinho"),
    "2026-12-20T12:00:00.000Z",
  );
});

test("carrinho: leitura respeita intervalo de 15 min pelo estado ultimo_carrinho", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, { checkouts: [] });
  servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  assert.equal(listaCheckoutsChamadas(amb).length, 1);
  assert.equal(
    await lerEstadoBanco(amb.banco, "ultimo_carrinho"),
    "2026-12-20T12:00:00.000Z",
  );

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(listaCheckoutsChamadas(amb).length, 1);

  amb.avancar(10 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(listaCheckoutsChamadas(amb).length, 2);
  assert.equal(
    await lerEstadoBanco(amb.banco, "ultimo_carrinho"),
    "2026-12-20T12:15:00.000Z",
  );
});

test("carrinho: paginação para em página inteira com mais de 24 h e limita a 3 páginas", async () => {
  const ambParada = criarAmbiente({ env: ENV_MARKETING });
  await preparar(ambParada);
  const antigos = Array.from({ length: 50 }, (_, i) =>
    criarCheckout({
      id: 1000 + i,
      created_at: "2026-12-19T10:00:00+0000",
    }),
  );
  const frescoPagina2 = criarCheckout({
    id: 2001,
    created_at: "2026-12-20T11:00:00+0000",
  });
  servirNuvemshopMarketing(ambParada.rede, {
    checkouts: [...antigos, frescoPagina2],
    clientes: [criarCliente({ email: frescoPagina2.contact_email })],
    pedidos: [],
  });
  servirGraph(ambParada);
  servirTelegram(ambParada.rede);

  await rodarCiclo(ambParada.ctx);

  const paginasParada = listaCheckoutsChamadas(ambParada).map((c) =>
    new URL(c.url).searchParams.get("page"),
  );
  assert.deepEqual(paginasParada, ["1"]);
  assert.equal(
    ambParada.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:2001'"),
    null,
  );

  const ambTres = criarAmbiente({ env: ENV_MARKETING });
  await preparar(ambTres);
  const filtrados = Array.from({ length: 150 }, (_, i) =>
    criarCheckout({
      id: 3000 + i,
      created_at: "2026-12-20T11:00:00+0000",
      completed_at: "2026-12-20T11:30:00+0000",
    }),
  );
  servirNuvemshopMarketing(ambTres.rede, { checkouts: filtrados });
  servirGraph(ambTres);
  servirTelegram(ambTres.rede);

  await rodarCiclo(ambTres.ctx);

  const paginasTres = listaCheckoutsChamadas(ambTres).map((c) =>
    new URL(c.url).searchParams.get("page"),
  );
  assert.deepEqual(paginasTres, ["1", "2", "3"]);
  assert.equal(
    ambTres.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'carrinho'",
    )?.total,
    0,
  );
});

test("carrinho: só gera linha para checkout recente, loja, aberto, com telefone e depois do início", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T05:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-20T03:30:00.000Z",
    ultimoCarrinho: "2026-12-20T04:44:00.000Z",
  });
  const checkouts = [
    criarCheckout({ id: 100, created_at: "2026-12-20T04:00:00+0000" }),
    criarCheckout({ id: 101, created_at: "2026-12-19T03:00:00+0000" }),
    criarCheckout({
      id: 102,
      created_at: "2026-12-20T04:00:00+0000",
      storefront: "meli",
    }),
    criarCheckout({
      id: 103,
      created_at: "2026-12-20T04:00:00+0000",
      completed_at: "2026-12-20T04:30:00+0000",
    }),
    criarCheckout({
      id: 104,
      created_at: "2026-12-20T04:00:00+0000",
      contact_phone: "",
    }),
    criarCheckout({ id: 105, created_at: "2026-12-20T03:00:00+0000" }),
  ];
  servirNuvemshopMarketing(amb.rede, { checkouts, clientes: [] });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const chaves = amb.banco
    .todos<{ chave: string; situacao: string }>(
      "SELECT chave, situacao FROM avisos WHERE tipo = 'carrinho' ORDER BY chave",
    );
  assert.deepEqual(chaves, [{ chave: "checkout:100", situacao: "novo" }]);
  assert.equal(graph.marketing.length, 0);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("carrinho visto às 2h fica novo e sai às 8h; o que passou de 24 h é descartado", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T05:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-19T00:00:00.000Z",
    ultimoCarrinho: "2026-12-20T04:44:00.000Z",
  });
  const checkoutA = criarCheckout({
    id: 200,
    created_at: "2026-12-20T04:00:00+0000",
    contact_phone: "21 99999-8888",
    contact_email: "a@exemplo.com",
  });
  const checkoutB = criarCheckout({
    id: 201,
    created_at: "2026-12-19T06:00:00+0000",
    contact_phone: "21 88888-7777",
    contact_email: "b@exemplo.com",
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkoutA, checkoutB],
    clientes: [
      criarCliente({ email: "a@exemplo.com", accepts_marketing: true }),
      criarCliente({ email: "b@exemplo.com", accepts_marketing: true }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:200'")
      ?.situacao,
    "novo",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:201'")
      ?.situacao,
    "novo",
  );
  assert.equal(graph.marketing.length, 0);

  amb.definirAgora("2026-12-20T11:00:00Z");
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.marketing[0].corpo.to, "5521999998888");
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:200'")
      ?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:201'")
      ?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("21. cliente que não aceitou ofertas não recebe lembrete de carrinho", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkoutA = criarCheckout({
    id: 300,
    contact_email: "a@exemplo.com",
    contact_phone: "21 99999-8888",
  });
  const checkoutB = criarCheckout({
    id: 301,
    contact_email: "b@exemplo.com",
    contact_phone: "21 88888-7777",
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkoutA, checkoutB],
    clientes: [
      criarCliente({ email: "a@exemplo.com", accepts_marketing: false }),
      criarCliente({
        email: "b@exemplo.com",
        accepts_marketing: "true" as unknown as boolean,
      }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:300'")
      ?.situacao,
    "descartado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:301'")
      ?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("cliente sem cadastro não recebe lembrete (lista vazia ou 404 Last page)", async () => {
  const ambVazio = criarAmbiente({ env: ENV_MARKETING });
  await preparar(ambVazio);
  servirNuvemshopMarketing(ambVazio.rede, {
    checkouts: [criarCheckout({ id: 310 })],
    clientes: [],
  });
  const graphVazio = servirGraph(ambVazio);
  servirTelegram(ambVazio.rede);
  await rodarCiclo(ambVazio.ctx);
  assert.equal(graphVazio.marketing.length, 0);
  assert.equal(
    ambVazio.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:310'")
      ?.situacao,
    "descartado",
  );

  const amb404 = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb404);
  servirNuvemshopMarketing(amb404.rede, {
    checkouts: [criarCheckout({ id: 311 })],
    clientes: [],
    falhar: (url) =>
      /\/customers$/.test(url.pathname)
        ? { status: 404, texto: "Last page is 0" }
        : null,
  });
  const graph404 = servirGraph(amb404);
  servirTelegram(amb404.rede);
  await rodarCiclo(amb404.ctx);
  assert.equal(graph404.marketing.length, 0);
  assert.equal(
    amb404.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:311'")
      ?.situacao,
    "descartado",
  );
  assert.ok(
    chamadasNuvemshop(amb404).some((c) => /\/customers$/.test(c.caminho)),
    "deve ter consultado customers mesmo com 404",
  );
});

test("22. cliente que compra antes do lembrete não recebe carrinho", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkout = criarCheckout({ id: 400, created_at: "2026-12-20T11:00:00+0000" });
  const pedidoPosterior = criarPedido({
    id: 9001,
    number: 1042,
    contact_email: "maria@exemplo.com",
    contact_phone: "21 99999-8888",
    payment_status: "pending",
    status: "open",
    created_at: "2026-12-20T11:30:00+0000",
    paid_at: null,
    updated_at: "2026-12-20T11:40:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [pedidoPosterior],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:400'")
      ?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  const consulta = chamadasNuvemshop(amb).find((c) => {
    const params = new URL(c.url).searchParams;
    return /\/orders$/.test(c.caminho) && params.has("q");
  });
  assert.ok(consulta);
  assert.ok(new URL(consulta.url).searchParams.get("created_at_min"));
});

test("pedido cancelado depois do checkout não bloqueia o lembrete", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkout = criarCheckout({ id: 401, created_at: "2026-12-20T11:00:00+0000" });
  const cancelado = criarPedido({
    id: 9002,
    number: 1043,
    contact_email: "maria@exemplo.com",
    contact_phone: "21 99999-8888",
    payment_status: "pending",
    status: "cancelled",
    cancelled_at: "2026-12-20T11:35:00+0000",
    created_at: "2026-12-20T11:30:00+0000",
    paid_at: null,
    updated_at: "2026-12-20T11:40:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [cancelado],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:401'")
      ?.situacao,
    "enviado",
  );
});

test("25. dois carrinhos do mesmo cliente em 48 h gera um único lembrete e descarta o segundo", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkoutA = criarCheckout({
    id: 501,
    created_at: "2026-12-20T10:00:00+0000",
  });
  const checkoutB = criarCheckout({
    id: 502,
    created_at: "2026-12-20T11:00:00+0000",
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkoutA, checkoutB],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:501'")
      ?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:502'")
      ?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("48 h: envio de marketing recente no telefone normalizado sem nono dígito bloqueia carrinho", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:999",
    tipo: "carrinho",
    telefone: "552199998888",
    situacao: "enviado",
    enviado_em: "2026-12-20T11:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 510, contact_phone: "21 99999-8888" })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:510'")
      ?.situacao,
    "descartado",
  );
});

test("envio de utilidade com custo zero não conta como intervalo de 48 h", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "fo:999:rastreio:BR9",
    tipo: "rastreio",
    telefone: "5521999998888",
    situacao: "enviado",
    enviado_em: "2026-12-20T11:00:00.000Z",
    enviado_por: "automatico",
    custo: 0,
    mensagem_id: 500,
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 511 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:511'")
      ?.situacao,
    "enviado",
  );
});

test("carrinho com um produto usa só o nome e o caminho da URL de abandono", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 520,
        products: [{ name: "Oversized X", quantity: 1 }],
        abandoned_checkout_url: "https://nbgstore.com.br/checkout/520",
      }),
    ],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_1_peca",
  );
  assert.deepEqual(parametrosBody(graph.marketing[0].corpo), [
    "Maria",
    "Oversized X",
  ]);
  const botoes = (graph.marketing[0].corpo.template.components ?? []).filter(
    (c: any) => c.type === "button",
  );
  const botaoUrl = botoes.find((c: any) => String(c.index) === "0");
  assert.equal(botaoUrl.parameters?.[0]?.text, "checkout/520");
});

test("carrinho: montarModelo devolve null sem peças válidas", () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  const base = {
    chave: "checkout:1",
    tipo: "carrinho" as const,
    pedido: "1",
    telefone: null,
    texto: "",
    origemId: "1",
  };
  for (const pecas of [undefined, 0, -1, 1.5, Number.NaN]) {
    assert.equal(montarModelo({ ...base, pecas }, amb.config), null);
  }
  assert.equal(
    montarModelo({ ...base, pecas: 1 }, amb.config)?.name,
    "carrinho_abandonado_1_peca",
  );
  assert.equal(
    montarModelo({ ...base, pecas: 2 }, amb.config)?.name,
    "carrinho_abandonado_combo",
  );
});

test("carrinho: 1 peça usa carrinho_abandonado_1_peca", async () => {
  const { graph } = await cicloCarrinho(
    criarCheckout({
      id: 521,
      products: [{ name: "Oversized X", quantity: 1 }],
    }),
  );

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_1_peca",
  );
});

test("carrinho: 2 peças do mesmo produto usa carrinho_abandonado_combo", async () => {
  const { graph } = await cicloCarrinho(
    criarCheckout({
      id: 522,
      products: [{ name: "Oversized X", quantity: 2 }],
    }),
  );

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_combo",
  );
});

test("carrinho: 2 produtos com 1 peça cada usa carrinho_abandonado_combo", async () => {
  const { graph } = await cicloCarrinho(
    criarCheckout({
      id: 523,
      products: [
        { name: "Oversized X", quantity: 1 },
        { name: "Moletom Y", quantity: 1 },
      ],
    }),
  );

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_combo",
  );
  assert.deepEqual(parametrosBody(graph.marketing[0].corpo), [
    "Maria",
    "Oversized X e mais 1",
  ]);
});

test("carrinho: quantity em texto vale como número inteiro", async () => {
  const umaPeca = await cicloCarrinho(
    criarCheckout({
      id: 524,
      products: [{ name: "Oversized X", quantity: "1" }],
    }),
  );
  assert.equal(umaPeca.graph.marketing.length, 1);
  assert.equal(
    umaPeca.graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_1_peca",
  );

  const tresPecas = await cicloCarrinho(
    criarCheckout({
      id: 525,
      products: [{ name: "Oversized X", quantity: "3" }],
    }),
  );
  assert.equal(tresPecas.graph.marketing.length, 1);
  assert.equal(
    tresPecas.graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_combo",
  );
});

test("carrinho: quantity ausente ou inválida descarta a linha sem enviar", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const listas = [
    [{ name: "Sem quantity" }],
    [{ name: "Zero", quantity: 0 }],
    [{ name: "Negativa", quantity: -1 }],
    [{ name: "Decimal", quantity: 1.5 }],
    [{ name: "Texto decimal", quantity: "2.5" }],
    [{ name: "Não numérica", quantity: "abc" }],
    [{ name: "Mista", quantity: 1 }, { name: "Faltando" }],
  ];
  const checkouts = listas.map((products, i) =>
    criarCheckout({
      id: 526 + i,
      contact_email: `invalido${i}@exemplo.com`,
      contact_phone: `21 9600000${String(i).padStart(2, "0")}`,
      products,
    }),
  );
  servirNuvemshopMarketing(amb.rede, {
    checkouts,
    clientes: checkouts.map((checkout) =>
      criarCliente({
        email: checkout.contact_email,
        accepts_marketing: true,
      }),
    ),
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  for (const checkout of checkouts) {
    const linha = amb.banco.um<any>(
      "SELECT situacao, custo FROM avisos WHERE chave = ?",
      `checkout:${checkout.id}`,
    );
    assert.equal(linha?.situacao, "descartado");
    assert.equal(Number(linha?.custo), 0);
  }
});

test("carrinho: modelo usa a quantidade da releitura, não da gravação", async () => {
  const checkout = criarCheckout({
    id: 534,
    products: [{ name: "Oversized X", quantity: 1 }],
  });
  const { graph } = await cicloCarrinho(checkout, {
    "534": {
      ...checkout,
      products: [{ name: "Oversized X", quantity: 2 }],
    },
  });

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_combo",
  );
});

test("carrinho: ciclo seguinte depois do envio não reenvia o mesmo checkout", async () => {
  const { amb, graph } = await cicloCarrinho(
    criarCheckout({
      id: 535,
      products: [{ name: "Oversized X", quantity: 1 }],
    }),
  );

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:535'")
      ?.situacao,
    "enviado",
  );

  amb.avancar(16 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE chave = 'checkout:535'",
    )?.total,
    1,
  );
});

test("carrinho: nos dois modelos, corpo tem dois parâmetros e os dois botões de hoje", async () => {
  const casos = [
    {
      id: 580,
      quantity: 1,
      modelo: "carrinho_abandonado_1_peca",
      parametros: ["Maria", "Oversized X"],
    },
    {
      id: 581,
      quantity: 2,
      modelo: "carrinho_abandonado_combo",
      parametros: ["Maria", "Oversized X"],
    },
  ];
  for (const caso of casos) {
    const amb = criarAmbiente({ env: ENV_MARKETING });
    await preparar(amb);
    servirNuvemshopMarketing(amb.rede, {
      checkouts: [
        criarCheckout({
          id: caso.id,
          products: [{ name: "Oversized X", quantity: caso.quantity }],
          abandoned_checkout_url: `https://nbgstore.com.br/checkouts/${caso.id}`,
        }),
      ],
      clientes: [criarCliente({ accepts_marketing: true })],
      pedidos: [],
    });
    const graph = servirGraph(amb);
    servirTelegram(amb.rede);

    await rodarCiclo(amb.ctx);

    assert.equal(graph.marketing.length, 1);
    const envio = graph.marketing[0];
    assert.equal(envio.corpo.template.name, caso.modelo);
    assert.equal(componenteBody(envio.corpo)?.parameters?.length, 2);
    assert.deepEqual(parametrosBody(envio.corpo), caso.parametros);
    const botoes = (envio.corpo.template.components ?? []).filter(
      (c: any) => c.type === "button",
    );
    assert.equal(botoes.length, 2);
    const botaoUrl = botoes.find((c: any) => String(c.index) === "0");
    assert.ok(botaoUrl, "deve ter botão url no índice 0");
    assert.equal(botaoUrl.sub_type, "url");
    assert.equal(botaoUrl.parameters?.[0]?.text, `checkouts/${caso.id}`);
    const botaoSair = botoes.find((c: any) => String(c.index) === "1");
    assert.ok(botaoSair, "deve ter botão quick_reply no índice 1");
    assert.equal(botaoSair.sub_type, "quick_reply");
    const parametroSair =
      botaoSair.parameters?.find((p: any) => p.payload !== undefined) ??
      botaoSair.parameters?.[0];
    assert.equal(parametroSair?.payload ?? parametroSair?.text, "SAIR");
  }
});

test("carrinho com URL de abandono vazia ou sem https é descartado", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({ id: 530, abandoned_checkout_url: "" }),
      criarCheckout({
        id: 531,
        abandoned_checkout_url: "http://nbgstore.com.br/checkouts/531",
      }),
    ],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:530'")
      ?.situacao,
    "descartado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:531'")
      ?.situacao,
    "descartado",
  );
});

test("carrinho relê o checkout antes de enviar e descarta se foi concluído", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  const checkout = criarCheckout({ id: 540 });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    checkoutPorId: {
      "540": { ...checkout, completed_at: "2026-12-20T11:30:00+0000" },
    },
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.ok(
    chamadasNuvemshop(amb).some((c) =>
      /\/checkouts\/540$/.test(c.caminho) && c.metodo === "GET",
    ),
    "deve reler o checkout",
  );
  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:540'")
      ?.situacao,
    "descartado",
  );
});

test("carrinho fora de AVISOS_AUTOMATICOS não sai; com carrinho na lista sai", async () => {
  const semCarrinho = { ...ENV_MARKETING, AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix,avaliacao" };
  const ambOff = criarAmbiente({ env: semCarrinho });
  await preparar(ambOff);
  servirNuvemshopMarketing(ambOff.rede, {
    checkouts: [criarCheckout({ id: 550 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graphOff = servirGraph(ambOff);
  servirTelegram(ambOff.rede);
  await rodarCiclo(ambOff.ctx);
  assert.equal(graphOff.marketing.length, 0);
  assert.equal(
    ambOff.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'carrinho' AND situacao = 'enviado'",
    )?.total,
    0,
  );

  const ambOn = criarAmbiente({ env: ENV_MARKETING });
  await preparar(ambOn);
  servirNuvemshopMarketing(ambOn.rede, {
    checkouts: [criarCheckout({ id: 551 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graphOn = servirGraph(ambOn);
  servirTelegram(ambOn.rede);
  await rodarCiclo(ambOn.ctx);
  assert.equal(graphOn.marketing.length, 1);
});

test("ENTREGA=cartao não lê checkouts nem envia marketing", async () => {
  const amb = criarAmbiente({ env: { ENTREGA: "cartao" } });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 560 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const telegram = servirTelegram(amb.rede);
  await rodarCiclo(amb.ctx);

  assert.equal(
    chamadasNuvemshop(amb).filter((c) => /\/checkouts/.test(c.caminho)).length,
    0,
  );
  assert.equal(
    amb.rede.chamadas.filter((c) => c.host === "graph.facebook.com").length,
    0,
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("24. lembrete que passaria do teto não sai e o grupo é avisado uma vez por mês", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      TETO_MARKETING_MES: "0.5",
      TARIFA_MARKETING: "0.3217",
    },
  });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:998",
    tipo: "carrinho",
    origem_id: "998",
    telefone: "5521888887777",
    situacao: "enviado",
    enviado_em: "2026-12-19T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3,
  });
  const nuvem = servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 600,
        contact_email: "a@exemplo.com",
        contact_phone: "21 99999-8888",
      }),
    ],
    clientes: [criarCliente({ email: "a@exemplo.com", accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:600'")
      ?.situacao,
    "descartado",
  );
  const avisosGrupo = () => telegram.enviados.filter((m) => !m.reply_markup);
  assert.equal(avisosGrupo().length, 1);
  assert.match(String(avisosGrupo()[0].text), /teto|limite|marketing/i);

  nuvem.checkouts.push(
    criarCheckout({
      id: 601,
      contact_email: "b@exemplo.com",
      contact_phone: "21 77777-6666",
      created_at: "2026-12-20T12:05:00+0000",
    }),
  );
  amb.avancar(16 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(avisosGrupo().length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:601'")
      ?.situacao,
    "descartado",
  );

  amb.definirAgora("2027-01-05T12:00:00Z");
  inserirAviso(amb, {
    chave: "checkout:997",
    tipo: "carrinho",
    origem_id: "997",
    telefone: "5521777776666",
    situacao: "enviado",
    enviado_em: "2027-01-02T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.25,
  });
  nuvem.checkouts.push(
    criarCheckout({
      id: 602,
      contact_email: "c@exemplo.com",
      contact_phone: "21 66666-5555",
      created_at: "2027-01-05T11:00:00+0000",
    }),
  );
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(avisosGrupo().length, 2);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:602'")
      ?.situacao,
    "descartado",
  );
});

test("teto: dois envios no mesmo ciclo não passam do teto e custo fora do mês não conta", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      TETO_MARKETING_MES: "0.5",
      TARIFA_MARKETING: "0.3217",
    },
  });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:990",
    tipo: "carrinho",
    origem_id: "990",
    telefone: "552100000001",
    situacao: "enviado",
    enviado_em: "2026-11-30T12:00:00.000Z",
    enviado_por: "automatico",
    custo: 10,
    mensagem_id: 500,
  });
  inserirAviso(amb, {
    chave: "checkout:991",
    tipo: "carrinho",
    origem_id: "991",
    telefone: "552100000002",
    situacao: "enviado",
    enviado_em: null,
    enviado_por: "automatico",
    custo: 10,
    mensagem_id: 501,
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 610,
        contact_email: "a@exemplo.com",
        contact_phone: "21 99999-8888",
        created_at: "2026-12-20T10:30:00+0000",
      }),
      criarCheckout({
        id: 611,
        contact_email: "b@exemplo.com",
        contact_phone: "21 88888-7777",
        created_at: "2026-12-20T10:45:00+0000",
      }),
    ],
    clientes: [
      criarCliente({ email: "a@exemplo.com", accepts_marketing: true }),
      criarCliente({ email: "b@exemplo.com", accepts_marketing: true }),
    ],
    pedidos: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  const linhas = amb.banco.todos<any>(
    "SELECT chave, situacao, custo FROM avisos WHERE chave IN ('checkout:610','checkout:611') ORDER BY chave",
  );
  const enviadas = linhas.filter((l) => l.situacao === "enviado");
  const descartadas = linhas.filter((l) => l.situacao === "descartado");
  assert.equal(enviadas.length, 1);
  assert.equal(descartadas.length, 1);
  assert.ok(Number(enviadas[0].custo) <= 0.5);
  assert.equal(Number(descartadas[0].custo), 0);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("custo é gravado antes da chamada e permanece quando a Meta não responde (incerto)", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 620 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  let vistoAntes: any = null;
  const graph = servirGraph(amb, (url, init) => {
    if (
      (init.method ?? "GET") === "POST" &&
      url.pathname.endsWith("/marketing_messages")
    ) {
      vistoAntes = amb.banco.um<any>(
        "SELECT situacao, custo, tentativas FROM avisos WHERE chave = 'checkout:620'",
      );
      const erro = new Error("tempo esgotado");
      erro.name = "TimeoutError";
      throw erro;
    }
    return null;
  });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.ok(vistoAntes, "linha deve existir durante a chamada");
  assert.equal(vistoAntes.situacao, "enviando");
  assert.ok(Math.abs(Number(vistoAntes.custo) - 0.3217) < 1e-6);
  const aviso = amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:620'");
  assert.equal(aviso.situacao, "incerto");
  assert.ok(Math.abs(Number(aviso.custo) - 0.3217) < 1e-6);
  assert.equal(aviso.mensagem_id, null);
  assert.equal(graph.marketing.length, 1);
  assert.equal(telegram.enviados.length, 1);
  assert.match(String(telegram.enviados[0].text), /incerto/i);
  assert.equal(telegram.enviados[0].reply_markup, undefined);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
});

test("recusa 4xx da Meta deixa carrinho como falhou, zera custo e nunca vira cartão", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 630 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb, (url, init) => {
    if (
      (init.method ?? "GET") === "POST" &&
      url.pathname.endsWith("/marketing_messages")
    ) {
      return {
        status: 400,
        json: { error: { code: 132001, title: "Template não existe" } },
      };
    }
    return null;
  });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const aviso = amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:630'");
  assert.equal(aviso.situacao, "falhou");
  assert.equal(Number(aviso.custo), 0);
  assert.equal(aviso.mensagem_id, null);
  assert.equal(graph.marketing.length, 1);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("429 três vezes descarta o carrinho sem cartão e zera o custo", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [criarCheckout({ id: 640 })],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  const graph = servirGraph(amb, (url, init) => {
    if (
      (init.method ?? "GET") === "POST" &&
      url.pathname.endsWith("/marketing_messages")
    ) {
      return { status: 429, json: { error: { code: 4, title: "Limite" } } };
    }
    return null;
  });
  const telegram = servirTelegram(amb.rede);

  for (let i = 0; i < 3; i++) {
    if (i > 0) amb.avancar(5 * 60_000);
    await rodarCiclo(amb.ctx);
    assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  }

  const aviso = amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:640'");
  assert.equal(graph.marketing.length, 3);
  assert.equal(aviso.situacao, "descartado");
  assert.equal(Number(aviso.tentativas), 3);
  assert.equal(Number(aviso.custo), 0);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 3);
});

test("status failed do webhook para carrinho e avaliação vira falhou sem cartão", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:700",
    tipo: "carrinho",
    origem_id: "700",
    telefone: "5521999998888",
    wamid: "wamid.falha.carrinho",
    situacao: "enviado",
    enviado_em: "2026-12-20T11:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
  });
  inserirAviso(amb, {
    chave: "pedido:9001:avaliacao",
    tipo: "avaliacao",
    pedido: "1042",
    origem_id: "9001",
    telefone: "5521999998888",
    wamid: "wamid.falha.avaliacao",
    situacao: "enviado",
    enviado_em: "2026-12-20T11:00:00.000Z",
    enviado_por: "automatico",
    custo: 0,
  });
  const resposta = await postarMeta(
    amb,
    payloadStatus([
      {
        id: "wamid.falha.carrinho",
        status: "failed",
        timestamp: "1766232000",
        recipient_id: "5521999998888",
        errors: [{ code: 131047, title: "Re-engagement message" }],
      },
      {
        id: "wamid.falha.avaliacao",
        status: "failed",
        timestamp: "1766232000",
        recipient_id: "5521999998888",
        errors: [{ code: 131047, title: "Re-engagement message" }],
      },
    ]),
  );
  assert.equal(resposta.status, 200);
  const carrinho = amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'checkout:700'");
  const avaliacao = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
  );
  assert.equal(carrinho.situacao, "falhou");
  assert.equal(avaliacao.situacao, "falhou");

  servirNuvemshopMarketing(amb.rede, { pedidos: [], checkouts: [], clientes: [] });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);
  await rodarCiclo(amb.ctx);

  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
  assert.equal(graph.marketing.length, 0);
});

test("27. pedido entregue há 5 dias em dois pacotes gera um único pedido de avaliação por utilidade", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const pedido = pedidoEntregue("2026-12-15T10:00:00+0000", {
    fulfillment_orders: [
      criarEnvio({
        id: 701,
        status: "DELIVERED",
        fulfilled_at: "2026-12-15T10:00:00+0000",
        updated_at: "2026-12-15T10:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-15T10:00:00+0000" },
        ],
        tracking_info: null,
      }),
      criarEnvio({
        id: 702,
        status: "DELIVERED",
        fulfilled_at: "2026-12-15T12:00:00+0000",
        updated_at: "2026-12-15T12:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-15T12:00:00+0000" },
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
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const consultaAvaliacao = chamadasNuvemshop(amb).find((c) => {
    if (!/\/orders$/.test(c.caminho)) return false;
    const params = new URL(c.url).searchParams;
    return params.get("status") === "any" && params.get("payment_status") === "paid";
  });
  assert.ok(consultaAvaliacao, "deve listar avaliações do dia");
  const params = new URL(consultaAvaliacao.url).searchParams;
  assert.equal(params.get("aggregates"), "fulfillment_orders");
  const limite = new Date(params.get("updated_at_min") ?? "").getTime();
  const esperado = new Date("2026-12-20T14:00:00Z").getTime() - 10 * 24 * 60 * 60 * 1000;
  assert.ok(Math.abs(limite - esperado) < 2000);
  assert.ok(
    String(await lerEstadoBanco(amb.banco, "ultima_avaliacao")).startsWith("2026-12-20"),
  );
  assert.ok(
    chamadasNuvemshop(amb).some((c) => /\/orders\/9001$/.test(c.caminho)),
    "deve reler o pedido antes de enviar",
  );

  assert.equal(graph.mensagens.length, 1);
  const envio = graph.mensagens[0];
  assert.equal(envio.caminho, `/v27.0/${ENV_MARKETING.META_PHONE_NUMBER_ID}/messages`);
  assert.equal(envio.corpo.to, "5521999998888");
  assert.equal(envio.corpo.type, "template");
  assert.equal(envio.corpo.template.name, "avaliacao_pedido");
  assert.deepEqual(envio.corpo.template.language, { code: "pt_BR" });
  assert.deepEqual(parametrosBody(envio.corpo), ["Maria", "1042"]);
  assert.equal(graph.marketing.length, 0);

  const avisos = amb.banco.todos<any>(
    "SELECT * FROM avisos WHERE tipo = 'avaliacao'",
  );
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].chave, "pedido:9001:avaliacao");
  assert.equal(avisos[0].situacao, "enviado");
  assert.equal(Number(avisos[0].custo), 0);
  assert.equal(avisos[0].telefone, "5521999998888");
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(60 * 60_000);
  await rodarCiclo(amb.ctx);
  const consultas = chamadasNuvemshop(amb).filter((c) => {
    const params = new URL(c.url).searchParams;
    return (
      /\/orders$/.test(c.caminho) &&
      params.get("status") === "any" &&
      params.get("payment_status") === "paid"
    );
  });
  assert.equal(consultas.length, 1, "avaliação é lida uma vez por dia");
  assert.equal(
    amb.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'avaliacao'",
    )?.total,
    1,
  );
});

test("avaliação lê uma vez por dia no primeiro ciclo a partir das 10h de Brasília", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T12:30:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  servirNuvemshopMarketing(amb.rede, { pedidos: [], checkouts: [], clientes: [] });
  servirGraph(amb);
  servirTelegram(amb.rede);

  const consultasAvaliacao = () =>
    chamadasNuvemshop(amb).filter((c) => {
      const params = new URL(c.url).searchParams;
      return (
        /\/orders$/.test(c.caminho) &&
        params.get("status") === "any" &&
        params.get("payment_status") === "paid"
      );
    });

  await rodarCiclo(amb.ctx);
  assert.equal(consultasAvaliacao().length, 0);
  assert.ok(
    String(await lerEstadoBanco(amb.banco, "ultima_avaliacao")).startsWith("2026-12-19"),
  );

  amb.definirAgora("2026-12-20T13:00:00Z");
  await rodarCiclo(amb.ctx);
  assert.equal(consultasAvaliacao().length, 1);
  assert.ok(
    String(await lerEstadoBanco(amb.banco, "ultima_avaliacao")).startsWith("2026-12-20"),
  );

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(consultasAvaliacao().length, 1);

  amb.definirAgora("2026-12-21T13:00:00Z");
  await rodarCiclo(amb.ctx);
  assert.equal(consultasAvaliacao().length, 2);
  assert.ok(
    String(await lerEstadoBanco(amb.banco, "ultima_avaliacao")).startsWith("2026-12-21"),
  );
});

test("26. cliente marcado com /problema não recebe pedido de avaliação", async () => {
  const amb = criarAmbiente({
    env: { ...ENV_MARKETING, TELEGRAM_ATENDENTES: "42" },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    "5521999998888",
    950,
    "2026-12-20T13:30:00.000Z",
  );
  servirTelegram(amb.rede);
  const update = {
    update_id: 900,
    message: {
      message_id: 601,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      text: "/problema",
    },
  };
  const resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.ok(
    amb.banco.um<any>("SELECT problema_em FROM preferencias WHERE telefone = '5521999998888'")
      ?.problema_em,
  );

  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [criarCliente({ accepts_marketing: true })],
  });
  const graph = servirGraph(amb);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.mensagens.length, 0);
  assert.equal(graph.marketing.length, 0);
  const aviso = amb.banco.um<any>(
    "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
  );
  assert.equal(aviso?.situacao, "descartado");
});

test("avaliação fora da janela 10h-19h espera e passou de 8 dias é descartada", async () => {
  const ambJanela = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T23:00:00Z",
  });
  await preparar(ambJanela, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");
  inserirAviso(ambJanela, {
    chave: "pedido:9001:avaliacao",
    tipo: "avaliacao",
    pedido: "1042",
    origem_id: "9001",
    situacao: "novo",
    telefone: null,
  });
  servirNuvemshopMarketing(ambJanela.rede, {
    pedidos: [],
    porId: { "9001": pedido },
    checkouts: [],
    clientes: [],
  });
  const graphJanela = servirGraph(ambJanela);
  servirTelegram(ambJanela.rede);

  await rodarCiclo(ambJanela.ctx);
  assert.equal(graphJanela.mensagens.length, 0);
  assert.equal(
    ambJanela.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "novo",
  );

  ambJanela.definirAgora("2026-12-21T13:00:00Z");
  await rodarCiclo(ambJanela.ctx);
  assert.equal(graphJanela.mensagens.length, 1);
  assert.equal(graphJanela.mensagens[0].corpo.template.name, "avaliacao_pedido");
  assert.equal(
    ambJanela.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "enviado",
  );

  const ambExpirado = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(ambExpirado, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const pedidoVelho = pedidoEntregue("2026-12-11T12:00:00+0000", { id: 9002 });
  inserirAviso(ambExpirado, {
    chave: "pedido:9002:avaliacao",
    tipo: "avaliacao",
    pedido: "1042",
    origem_id: "9002",
    situacao: "novo",
  });
  servirNuvemshopMarketing(ambExpirado.rede, {
    pedidos: [pedidoVelho],
    porId: { "9002": pedidoVelho },
    checkouts: [],
    clientes: [],
  });
  const graphExpirado = servirGraph(ambExpirado);
  servirTelegram(ambExpirado.rede);

  await rodarCiclo(ambExpirado.ctx);
  assert.equal(graphExpirado.mensagens.length, 0);
  assert.equal(
    ambExpirado.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9002:avaliacao'",
    )?.situacao,
    "descartado",
  );
});

test("avaliação só nasce quando todos os envios são entregues, sem cancelamento, entre 5 e 8 dias e depois do início", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-15T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const valido = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9101,
    number: 1101,
    contact_phone: "21 99999-8801",
    contact_email: "o1@exemplo.com",
  });
  const parcial = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9102,
    number: 1102,
    contact_phone: "21 99999-8802",
    contact_email: "o2@exemplo.com",
    fulfillment_orders: [
      criarEnvio({
        id: 7201,
        status: "DELIVERED",
        fulfilled_at: "2026-12-15T12:00:00+0000",
        updated_at: "2026-12-15T12:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-15T12:00:00+0000" },
        ],
      }),
      criarEnvio({
        id: 7202,
        status: "SHIPPED",
        fulfilled_at: null,
        updated_at: "2026-12-15T13:00:00+0000",
        status_history: [{ to_status: "SHIPPED", happened_at: "2026-12-15T13:00:00+0000" }],
      }),
    ],
  });
  const cedo = pedidoEntregue("2026-12-16T12:00:00+0000", {
    id: 9103,
    number: 1103,
    contact_phone: "21 99999-8803",
    contact_email: "o3@exemplo.com",
  });
  const tarde = pedidoEntregue("2026-12-11T10:00:00+0000", {
    id: 9104,
    number: 1104,
    contact_phone: "21 99999-8804",
    contact_email: "o4@exemplo.com",
  });
  const cancelado = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9105,
    number: 1105,
    contact_phone: "21 99999-8805",
    contact_email: "o5@exemplo.com",
    status: "cancelled",
    cancelled_at: "2026-12-16T10:00:00+0000",
  });
  const antesInicio = pedidoEntregue("2026-12-14T18:00:00+0000", {
    id: 9106,
    number: 1106,
    contact_phone: "21 99999-8806",
    contact_email: "o6@exemplo.com",
  });
  const nonShippable = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9107,
    number: 1107,
    contact_phone: "21 99999-8807",
    contact_email: "o7@exemplo.com",
    fulfillment_orders: [
      criarEnvio({
        id: 7203,
        status: "DELIVERED",
        fulfilled_at: "2026-12-15T12:00:00+0000",
        updated_at: "2026-12-15T12:00:00+0000",
        status_history: [
          { to_status: "DELIVERED", happened_at: "2026-12-15T12:00:00+0000" },
        ],
      }),
      criarEnvio({
        id: 7204,
        status: "CANCELLED",
        shipping: {
          type: "non-shippable",
          carrier: null,
          option: { name: "Não aplicável" },
        },
        fulfilled_at: null,
        updated_at: "2026-12-15T12:00:00+0000",
        status_history: null,
      }),
    ],
  });
  const pedidos = [valido, parcial, cedo, tarde, cancelado, antesInicio, nonShippable];
  servirNuvemshopMarketing(amb.rede, {
    pedidos,
    checkouts: [],
    clientes: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const chaves = amb.banco
    .todos<{ chave: string }>(
      "SELECT chave FROM avisos WHERE tipo = 'avaliacao' ORDER BY chave",
    )
    .map((l) => l.chave);
  assert.deepEqual(chaves, [
    "pedido:9101:avaliacao",
    "pedido:9107:avaliacao",
  ]);
  assert.equal(graph.mensagens.length, 2);
});

test("CATEGORIA_AVALIACAO=marketing usa marketing_messages com custo", async () => {
  const amb = criarAmbiente({
    env: { ...ENV_MARKETING, CATEGORIA_AVALIACAO: "marketing" },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [criarCliente({ accepts_marketing: true })],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.mensagens.length, 0);
  const envio = graph.marketing[0];
  assert.equal(envio.caminho, `/v27.0/${ENV_MARKETING.META_PHONE_NUMBER_ID}/marketing_messages`);
  assert.equal(envio.corpo.template.name, "avaliacao_pedido");
  assert.deepEqual(parametrosBody(envio.corpo), ["Maria", "1042"]);
  const aviso = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
  );
  assert.equal(aviso.situacao, "enviado");
  assert.ok(Math.abs(Number(aviso.custo) - 0.3217) < 1e-6);
  assert.ok(aviso.enviado_em);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("avaliação marketing não sai sem aceite, dentro de 48 h ou acima do teto", async () => {
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");

  const semAceite = criarAmbiente({
    env: { ...ENV_MARKETING, CATEGORIA_AVALIACAO: "marketing" },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(semAceite, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  servirNuvemshopMarketing(semAceite.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [criarCliente({ accepts_marketing: false })],
  });
  const graphSem = servirGraph(semAceite);
  servirTelegram(semAceite.rede);
  await rodarCiclo(semAceite.ctx);
  assert.equal(graphSem.marketing.length, 0);
  assert.equal(
    semAceite.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "descartado",
  );

  const em48h = criarAmbiente({
    env: { ...ENV_MARKETING, CATEGORIA_AVALIACAO: "marketing" },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(em48h, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  inserirAviso(em48h, {
    chave: "checkout:995",
    tipo: "carrinho",
    origem_id: "995",
    telefone: "5521999998888",
    situacao: "enviado",
    enviado_em: "2026-12-20T13:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
  });
  servirNuvemshopMarketing(em48h.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [criarCliente({ accepts_marketing: true })],
  });
  const graph48 = servirGraph(em48h);
  servirTelegram(em48h.rede);
  await rodarCiclo(em48h.ctx);
  assert.equal(graph48.marketing.length, 0);
  assert.equal(
    em48h.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "descartado",
  );

  const teto = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      CATEGORIA_AVALIACAO: "marketing",
      TETO_MARKETING_MES: "0.5",
      TARIFA_MARKETING: "0.3217",
    },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(teto, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  inserirAviso(teto, {
    chave: "checkout:996",
    tipo: "carrinho",
    origem_id: "996",
    telefone: "5521888887777",
    situacao: "enviado",
    enviado_em: "2026-12-19T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3,
  });
  servirNuvemshopMarketing(teto.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [criarCliente({ accepts_marketing: true })],
  });
  const graphTeto = servirGraph(teto);
  servirTelegram(teto.rede);
  await rodarCiclo(teto.ctx);
  assert.equal(graphTeto.marketing.length, 0);
  assert.equal(
    teto.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "descartado",
  );
});

test("ENTREGA=teste só envia carrinho e avaliação para TESTE_TELEFONES e descarta os demais", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      ENTREGA: "teste",
      TESTE_TELEFONES: "21 99999-8888",
    },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const checkoutOk = criarCheckout({
    id: 720,
    contact_email: "a@exemplo.com",
    contact_phone: "21 99999-8888",
    created_at: "2026-12-20T13:00:00+0000",
  });
  const checkoutFora = criarCheckout({
    id: 721,
    contact_email: "b@exemplo.com",
    contact_phone: "21 88888-7777",
    created_at: "2026-12-20T13:00:00+0000",
  });
  const pedidoOk = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9201,
    number: 1201,
    contact_email: "a@exemplo.com",
    contact_phone: "21 99999-8888",
  });
  const pedidoFora = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9202,
    number: 1202,
    contact_email: "b@exemplo.com",
    contact_phone: "21 88888-7777",
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkoutOk, checkoutFora],
    clientes: [
      criarCliente({ email: "a@exemplo.com", accepts_marketing: true }),
      criarCliente({ email: "b@exemplo.com", accepts_marketing: true }),
    ],
    pedidos: [pedidoOk, pedidoFora],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.marketing[0].corpo.to, "5521999998888");
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:720'")
      ?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:721'")
      ?.situacao,
    "descartado",
  );
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.template.name, "avaliacao_pedido");
  assert.equal(graph.mensagens[0].corpo.to, "5521999998888");
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9201:avaliacao'",
    )?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9202:avaliacao'",
    )?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("avaliação fora de AVISOS_AUTOMATICOS não sai; com avaliação na lista sai", async () => {
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");
  const ambOff = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix,carrinho",
    },
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(ambOff, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  servirNuvemshopMarketing(ambOff.rede, { pedidos: [pedido], checkouts: [], clientes: [] });
  const graphOff = servirGraph(ambOff);
  servirTelegram(ambOff.rede);
  await rodarCiclo(ambOff.ctx);
  assert.equal(graphOff.mensagens.length, 0);
  assert.equal(
    ambOff.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'avaliacao' AND situacao = 'enviado'",
    )?.total,
    0,
  );

  const ambOn = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(ambOn, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  servirNuvemshopMarketing(ambOn.rede, { pedidos: [pedido], checkouts: [], clientes: [] });
  const graphOn = servirGraph(ambOn);
  servirTelegram(ambOn.rede);
  await rodarCiclo(ambOn.ctx);
  assert.equal(graphOn.mensagens.length, 1);
});

test("preferência gravada bloqueia carrinho e avaliação na hora do envio", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  amb.banco.executar(
    "INSERT INTO preferencias (telefone, saiu_em) VALUES (?, ?)",
    "5521999998888",
    "2026-12-20T10:00:00.000Z",
  );
  inserirAviso(amb, {
    chave: "checkout:860",
    tipo: "carrinho",
    origem_id: "860",
    situacao: "novo",
  });
  inserirAviso(amb, {
    chave: "pedido:9700:avaliacao",
    tipo: "avaliacao",
    pedido: "1300",
    origem_id: "9700",
    situacao: "novo",
  });
  const checkout = criarCheckout({ id: 860 });
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9700,
    number: 1300,
  });
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    checkoutPorId: { "860": checkout },
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [pedido],
    porId: { "9700": pedido },
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:860'")
      ?.situacao,
    "descartado",
  );
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9700:avaliacao'",
    )?.situacao,
    "descartado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});

test("saída por texto SAIR grava preferência, copia ao tópico e responde uma única vez", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  const entrada = mensagemTexto("5521999998888", "wamid.sair1", "  sAiR.  ");
  const { mensagem, contato } = mensagemParaPayload(entrada);
  const primeira = await postarMeta(amb, payloadMensagem([mensagem], [contato]));
  assert.equal(primeira.status, 200);

  const pref = amb.banco.um<any>(
    "SELECT * FROM preferencias WHERE telefone = '5521999998888'",
  );
  assert.ok(pref?.saiu_em);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.to, "5521999998888");
  assert.equal(graph.mensagens[0].corpo.type, "text");
  assert.equal(corpoConfirmacaoSaida(graph.mensagens[0].corpo), TEXTO_SAIDA);
  assert.ok(
    telegram.enviados.some((m) => String(m.text ?? "").includes("sAiR.")),
    "mensagem deve ser copiada ao tópico",
  );

  const segundaEntrada = mensagemTexto("5521999998888", "wamid.sair2", "SAIR!");
  const segundo = mensagemParaPayload(segundaEntrada);
  const segunda = await postarMeta(amb, payloadMensagem([segundo.mensagem], [segundo.contato]));
  assert.equal(segunda.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.ok(
    amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );
});

test("frase com sair no meio não descadastra", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  const entrada = mensagemTexto(
    "5521999998888",
    "wamid.meio",
    "quero sair com a camisa",
  );
  const { mensagem, contato } = mensagemParaPayload(entrada);
  const resposta = await postarMeta(amb, payloadMensagem([mensagem], [contato]));
  assert.equal(resposta.status, 200);

  const pref = amb.banco.um<any>(
    "SELECT * FROM preferencias WHERE telefone = '5521999998888'",
  );
  assert.equal(pref?.saiu_em ?? null, null);
  assert.equal(graph.mensagens.length, 0);
  assert.ok(
    telegram.enviados.some((m) =>
      String(m.text ?? "").includes("quero sair com a camisa"),
    ),
  );
});

test("botões SAIR (button.payload e interactive.button_reply.id) descadastram e confirmam", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  const interativo = {
    from: "5521999998888",
    id: "wamid.botao1",
    timestamp: "1766232000",
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: "SAIR", title: "Não quero mais ofertas" },
    },
  };
  const r1 = await postarMeta(
    amb,
    payloadMensagem([interativo], [{ profile: { name: "Maria" }, wa_id: "5521999998888" }]),
  );
  assert.equal(r1.status, 200);

  const botao = {
    from: "5521888887777",
    id: "wamid.botao2",
    timestamp: "1766232000",
    type: "button",
    button: { payload: "SAIR", text: "Não quero mais ofertas" },
  };
  const r2 = await postarMeta(
    amb,
    payloadMensagem([botao], [{ profile: { name: "João" }, wa_id: "5521888887777" }]),
  );
  assert.equal(r2.status, 200);

  for (const telefone of ["5521999998888", "5521888887777"]) {
    assert.ok(
      amb.banco.um<any>(
        "SELECT saiu_em FROM preferencias WHERE telefone = ?",
        telefone,
      )?.saiu_em,
      `saída deve ser gravada para ${telefone}`,
    );
  }
  assert.equal(graph.mensagens.length, 2);
  assert.equal(corpoConfirmacaoSaida(graph.mensagens[0].corpo), TEXTO_SAIDA);
  assert.equal(corpoConfirmacaoSaida(graph.mensagens[1].corpo), TEXTO_SAIDA);
});

test("saída é gravada mesmo se o Telegram falhar", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  servirTelegram(amb.rede, { falharEnvio: true });
  servirGraph(amb);
  const entrada = mensagemTexto("5521999998888", "wamid.sairfalha", "sair");
  const { mensagem, contato } = mensagemParaPayload(entrada);
  await postarMeta(amb, payloadMensagem([mensagem], [contato]));
  assert.ok(
    amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );
});

test("23. cliente que saiu não recebe carrinho nem avaliação", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  const entrada = mensagemTexto("5521999998888", "wamid.saiu", "sair");
  const { mensagem, contato } = mensagemParaPayload(entrada);
  const saida = await postarMeta(amb, payloadMensagem([mensagem], [contato]));
  assert.equal(saida.status, 200);
  assert.equal(graph.mensagens.length, 1);

  const checkout = criarCheckout({
    id: 800,
    contact_email: "maria@exemplo.com",
    contact_phone: "21 99999-8888",
    created_at: "2026-12-20T13:00:00+0000",
  });
  const pedido = pedidoEntregue("2026-12-15T12:00:00+0000");
  servirNuvemshopMarketing(amb.rede, {
    checkouts: [checkout],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [pedido],
  });

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:800'")
      ?.situacao,
    "descartado",
  );
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9001:avaliacao'",
    )?.situacao,
    "descartado",
  );
});

test("saída não bloqueia avisos de rastreio", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  const entrada = mensagemTexto("5521999998888", "wamid.sairastreio", "sair");
  const { mensagem, contato } = mensagemParaPayload(entrada);
  const saida = await postarMeta(amb, payloadMensagem([mensagem], [contato]));
  assert.equal(saida.status, 200);
  assert.ok(
    amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = '5521999998888'",
    )?.saiu_em,
  );

  const pedido = criarPedido({
    id: 9301,
    number: 1401,
    contact_phone: "21 99999-8888",
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshopMarketing(amb.rede, { pedidos: [pedido], checkouts: [], clientes: [] });
  await rodarCiclo(amb.ctx);

  assert.equal(graph.mensagens.length, 2);
  const rastreio = graph.mensagens.find(
    (m) => m.corpo?.template?.name === "pedido_despachado_rastreio",
  );
  assert.ok(rastreio);
  assert.equal(rastreio.corpo.to, "5521999998888");
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave LIKE 'fo:701:rastreio:%'",
    )?.situacao,
    "enviado",
  );
});

test("número com e sem nono dígito é o mesmo cliente na saída e no carrinho", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  const entrada = mensagemTexto("552199998888", "wamid.nono", "sair");
  const { mensagem, contato } = mensagemParaPayload(entrada);
  const resposta = await postarMeta(
    amb,
    payloadMensagem([mensagem], [{ profile: { name: "Maria" }, wa_id: "552199998888" }]),
  );
  assert.equal(resposta.status, 200);
  const pref = amb.banco.um<any>("SELECT * FROM preferencias");
  assert.equal(pref.telefone, "5521999998888");
  assert.ok(pref.saiu_em);

  servirNuvemshopMarketing(amb.rede, {
    checkouts: [
      criarCheckout({
        id: 810,
        contact_email: "maria@exemplo.com",
        contact_phone: "21 99999-8888",
      }),
    ],
    clientes: [criarCliente({ accepts_marketing: true })],
    pedidos: [],
  });
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:810'")
      ?.situacao,
    "descartado",
  );
});

test("medição: pedido pago após lembrete grava recuperado no lembrete mais recente uma vez", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:1",
    tipo: "carrinho",
    origem_id: "1",
    telefone: "5521999998888",
    situacao: "enviado",
    enviado_em: "2026-12-19T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
    criado_em: "2026-12-19T09:00:00.000Z",
    mudou_em: "2026-12-19T10:00:00.000Z",
  });
  inserirAviso(amb, {
    chave: "checkout:2",
    tipo: "carrinho",
    origem_id: "2",
    telefone: "552199998888",
    situacao: "enviado",
    enviado_em: "2026-12-19T15:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
    criado_em: "2026-12-19T14:00:00.000Z",
    mudou_em: "2026-12-19T15:00:00.000Z",
  });
  const pedido = criarPedido({
    id: 9001,
    number: 1042,
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-20T11:00:00+0000",
    paid_at: "2026-12-20T11:05:00+0000",
    updated_at: "2026-12-20T12:00:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  const nuvem = servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedido],
    checkouts: [],
    clientes: [],
  });
  const graph = servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:2'")
      ?.recuperado,
    "9001",
  );
  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:1'")
      ?.recuperado,
    null,
  );
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);

  nuvem.pedidos[0].updated_at = "2026-12-20T12:05:00+0000";
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:2'")
      ?.recuperado,
    "9001",
  );
  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:1'")
      ?.recuperado,
    null,
  );
});

test("medição ignora pedido não pago, origem inválida ou criado depois de 3 dias", async () => {
  const amb = criarAmbiente({ env: ENV_MARKETING });
  await preparar(amb);
  inserirAviso(amb, {
    chave: "checkout:3",
    tipo: "carrinho",
    origem_id: "3",
    telefone: "5521999998888",
    situacao: "enviado",
    enviado_em: "2026-12-16T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
  });
  inserirAviso(amb, {
    chave: "checkout:4",
    tipo: "carrinho",
    origem_id: "4",
    telefone: "5521888887777",
    situacao: "enviado",
    enviado_em: "2026-12-19T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
  });
  const naoPago = criarPedido({
    id: 9401,
    number: 1501,
    contact_phone: "21 99999-8888",
    payment_status: "pending",
    status: "open",
    created_at: "2026-12-17T10:00:00+0000",
    paid_at: null,
    updated_at: "2026-12-20T11:50:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  const origemInvalida = criarPedido({
    id: 9402,
    number: 1502,
    origin: "shopee",
    channel: "shopee",
    contact_phone: "21 99999-8888",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-17T11:00:00+0000",
    paid_at: "2026-12-17T11:05:00+0000",
    updated_at: "2026-12-20T11:50:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  const tardio = criarPedido({
    id: 9403,
    number: 1503,
    contact_phone: "21 99999-8888",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-20T11:00:00+0000",
    paid_at: "2026-12-20T11:05:00+0000",
    updated_at: "2026-12-20T11:50:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  const valido = criarPedido({
    id: 9404,
    number: 1504,
    contact_phone: "21 88888-7777",
    contact_email: "joao@exemplo.com",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-20T11:00:00+0000",
    paid_at: "2026-12-20T11:05:00+0000",
    updated_at: "2026-12-20T11:50:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [naoPago, origemInvalida, tardio, valido],
    checkouts: [],
    clientes: [],
  });
  servirGraph(amb);
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:3'")
      ?.recuperado,
    null,
  );
  assert.equal(
    amb.banco.um<any>("SELECT recuperado FROM avisos WHERE chave = 'checkout:4'")
      ?.recuperado,
    "9404",
  );
});

test("resumo de segunda mostra lembretes da semana, recuperados, valor relido e gasto do mês", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-21T12:00:00Z",
  });
  const pedido1 = criarPedido({
    id: 1042,
    number: 42,
    total: "189.90",
  });
  const pedido2 = criarPedido({
    id: 1043,
    number: 43,
    total: "310.00",
  });
  servirNuvemshopMarketing(amb.rede, {
    porId: { "1042": pedido1, "1043": pedido2 },
    pedidos: [pedido1, pedido2],
  });
  const telegram = servirTelegram(amb.rede);
  inserirAviso(amb, {
    chave: "checkout:901",
    tipo: "carrinho",
    origem_id: "901",
    telefone: "5521999998888",
    mensagem_id: 600,
    wamid: "wamid.recuperado.1042",
    situacao: "enviado",
    criado_em: "2026-12-18T10:00:00.000Z",
    mudou_em: "2026-12-18T10:00:00.000Z",
    enviado_em: "2026-12-18T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
    recuperado: "1042",
  });
  inserirAviso(amb, {
    chave: "checkout:902",
    tipo: "carrinho",
    origem_id: "902",
    telefone: "5521888887777",
    mensagem_id: 601,
    wamid: "wamid.recuperado.1043",
    situacao: "enviado",
    criado_em: "2026-12-19T10:00:00.000Z",
    mudou_em: "2026-12-19T10:00:00.000Z",
    enviado_em: "2026-12-19T10:00:00.000Z",
    enviado_por: "automatico",
    custo: 0.3217,
    recuperado: "1043",
  });
  inserirAviso(amb, {
    chave: "checkout:903",
    tipo: "carrinho",
    origem_id: "903",
    telefone: "5521777776666",
    situacao: "enviado",
    criado_em: "2026-11-30T12:00:00.000Z",
    mudou_em: "2026-11-30T12:00:00.000Z",
    enviado_em: "2026-11-30T12:00:00.000Z",
    enviado_por: "automatico",
    custo: 9.99,
  });
  inserirAviso(amb, {
    chave: "fo:1:rastreio:X",
    tipo: "rastreio",
    origem_id: "1",
    telefone: "5521999998888",
    situacao: "enviado",
    criado_em: "2026-12-19T11:00:00.000Z",
    mudou_em: "2026-12-19T11:00:00.000Z",
    enviado_em: "2026-12-19T11:00:00.000Z",
    enviado_por: "automatico",
    custo: 0,
  });

  await mandarResumo(amb.ctx);

  assert.equal(telegram.enviados.length, 1);
  const texto = String(telegram.enviados[0].text);
  assert.match(texto, /Resumo das 9h/);
  assert.match(texto, /lembrete[^\n]*\b2\b/i);
  assert.match(texto, /recuperad[oa]s?[^\n]*\b2\b/i);
  assert.match(texto, /R\$\s*499,90/);
  assert.match(texto, /R\$\s*0,64/);
  const caminhos = chamadasNuvemshop(amb).map((c) => c.caminho);
  assert.ok(caminhos.some((c) => c.endsWith("/orders/1042")));
  assert.ok(caminhos.some((c) => c.endsWith("/orders/1043")));
});

test("resumo relê no máximo 20 pedidos recuperados para calcular o valor", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-21T12:00:00Z",
  });
  const porId: Record<string, Pedido | null> = {};
  const pedidos: Pedido[] = [];
  for (let i = 0; i < 21; i++) {
    const numero = String(1040 + i);
    const pedido = criarPedido({
      id: Number(numero),
      number: Number(numero),
      total: "10.00",
    });
    porId[numero] = pedido;
    pedidos.push(pedido);
  }
  servirNuvemshopMarketing(amb.rede, { porId, pedidos });
  const telegram = servirTelegram(amb.rede);
  for (let i = 0; i < 21; i++) {
    const numero = String(1040 + i);
    inserirAviso(amb, {
      chave: `checkout:${910 + i}`,
      tipo: "carrinho",
      origem_id: String(910 + i),
      telefone: `55219999988${String(i).padStart(2, "0")}`,
      mensagem_id: 700 + i,
      wamid: `wamid.resumo.${i}`,
      situacao: "enviado",
      criado_em: "2026-12-19T10:00:00.000Z",
      mudou_em: "2026-12-19T10:00:00.000Z",
      enviado_em: "2026-12-19T10:00:00.000Z",
      enviado_por: "automatico",
      custo: 0.1,
      recuperado: numero,
    });
  }

  await mandarResumo(amb.ctx);

  const detalhes = chamadasNuvemshop(amb).filter((c) =>
    /\/orders\/\d+$/.test(c.caminho),
  );
  assert.equal(detalhes.length, 20);
  const texto = String(telegram.enviados[0].text);
  assert.match(texto, /R\$\s*200,00/);
});

test("defeito a: foto ou documento com legenda // é nota interna e nada vai para a Meta", async () => {
  const amb = criarAmbiente({
    env: { ...ENV_MARKETING, TELEGRAM_ATENDENTES: "42" },
  });
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    "5521999998888",
    950,
    "2026-12-20T11:30:00.000Z",
  );
  const telegram = servirTelegram(amb.rede, {
    arquivos: {
      foto: { file_path: "fotos/foto.jpg", file_size: 4 },
      doc: { file_path: "docs/nota.pdf", file_size: 4 },
    },
  });
  const graph = servirGraph(amb);

  const updateFoto = {
    update_id: 500,
    message: {
      message_id: 710,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      caption: "// nota interna da foto",
      photo: [{ file_id: "foto", width: 800, height: 600, file_size: 4 }],
    },
  };
  const respostaFoto = await tratar(
    requisicaoTelegram(updateFoto, "segredo-teste"),
    amb.ctx,
  );
  assert.equal(respostaFoto.status, 200);

  const updateDoc = {
    update_id: 501,
    message: {
      message_id: 711,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      caption: "// nota interna do documento",
      document: {
        file_id: "doc",
        file_name: "contrato.pdf",
        mime_type: "application/pdf",
      },
    },
  };
  const respostaDoc = await tratar(
    requisicaoTelegram(updateDoc, "segredo-teste"),
    amb.ctx,
  );
  assert.equal(respostaDoc.status, 200);

  assert.equal(graph.chamadas.length, 0, "nada vai para a Meta (nem upload, nem mensagem)");
  assert.equal(telegram.reacoes.length, 0);
});

test("defeito b: 60 rastreios pendentes às 23h fazem no máximo 45 chamadas e o alerta de 7 dias sai", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_MARKETING,
      AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix",
    },
    agora: "2026-12-21T02:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-18T00:00:00.000Z",
    cursor: "2026-12-21T01:50:00.000Z",
    ultimoAlerta: "2026-12-21T01:55:00.000Z",
    ultimoCarrinho: "2026-12-21T01:50:00.000Z",
    ultimaAvaliacao: "2026-12-20",
  });
  const porId: Record<string, Pedido | null> = {};
  const base = new Date("2026-12-20T20:00:00Z").getTime();
  for (let i = 0; i < 60; i++) {
    const id = 9000 + i;
    const numero = 2000 + i;
    const envioId = 7000 + i;
    const codigo = `BR${i}`;
    const pedido = criarPedido({
      id,
      number: numero,
      contact_phone: "21 99999-8888",
      updated_at: "2026-12-20T20:00:00+0000",
      fulfillment_orders: [
        criarEnvio({
          id: envioId,
          tracking_info: { code: codigo, url: "" },
        }),
      ],
    });
    porId[String(id)] = pedido;
    const criado = new Date(base + i * 1000).toISOString();
    inserirAviso(amb, {
      chave: `fo:${envioId}:rastreio:${codigo}`,
      tipo: "rastreio",
      pedido: String(numero),
      origem_id: String(id),
      criado_em: criado,
      mudou_em: criado,
      telefone: "5521999998888",
      situacao: "novo",
    });
  }
  const alerta = criarPedido({
    id: 9500,
    number: 3000,
    contact_phone: "21 99999-8888",
    payment_status: "paid",
    status: "open",
    created_at: "2026-12-12T09:00:00+0000",
    paid_at: "2026-12-12T10:00:00+0000",
    updated_at: "2026-12-20T20:00:00+0000",
    fulfillment_orders: [],
    fulfillments: [],
  });
  porId["9500"] = alerta;
  inserirAviso(amb, {
    chave: "pedido:9500:alerta48h",
    tipo: "alerta48h",
    pedido: "3000",
    origem_id: "9500",
    criado_em: "2026-12-21T01:30:00.000Z",
    mudou_em: "2026-12-21T01:30:00.000Z",
    telefone: "5521999998888",
    situacao: "novo",
  });
  servirNuvemshop(amb.rede, { pedidos: [], porId });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  await rodarCiclo(amb.ctx);

  assert.ok(
    amb.rede.chamadas.length <= 45,
    `ciclo fez ${amb.rede.chamadas.length} chamadas externas`,
  );
  const cartoes = telegram.enviados.filter((m) => m.reply_markup);
  const cartaoAlerta = cartoes.find((m) => /#3000/.test(String(m.text)));
  assert.ok(cartaoAlerta, "cartão do alerta de 7 dias deve sair mesmo fora do horário da Meta");
  assert.match(String(cartaoAlerta.text), /Alerta 7 dias/);
  const avisoAlerta = amb.banco.um<any>(
    "SELECT mensagem_id FROM avisos WHERE chave = 'pedido:9500:alerta48h'",
  );
  assert.ok(avisoAlerta?.mensagem_id);
  assert.equal(graph.mensagens.length, 0);
});

test("defeito b: ciclo cheio com carrinho, avaliação e entregas fica em até 45 chamadas e o resto sai depois", async () => {
  const amb = criarAmbiente({
    env: ENV_MARKETING,
    agora: "2026-12-20T14:00:00Z",
  });
  await preparar(amb, {
    inicio: "2026-12-01T00:00:00.000Z",
    ultimaAvaliacao: "2026-12-19",
  });
  const porId: Record<string, Pedido | null> = {};
  const base = new Date("2026-12-20T13:20:00Z").getTime();
  for (let i = 0; i < 25; i++) {
    const id = 9300 + i;
    const numero = 4000 + i;
    const envioId = 7300 + i;
    const codigo = `FC${i}`;
    const pedido = criarPedido({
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
    porId[String(id)] = pedido;
    const criado = new Date(base + i * 1000).toISOString();
    inserirAviso(amb, {
      chave: `fo:${envioId}:rastreio:${codigo}`,
      tipo: "rastreio",
      pedido: String(numero),
      origem_id: String(id),
      criado_em: criado,
      mudou_em: criado,
      telefone: "5521999998888",
      situacao: "novo",
    });
  }
  const checkout = criarCheckout({
    id: 850,
    contact_email: "carrinho@exemplo.com",
    contact_phone: "21 99999-8888",
    created_at: "2026-12-20T13:00:00+0000",
  });
  const pedidoAvaliacao = pedidoEntregue("2026-12-15T12:00:00+0000", {
    id: 9600,
    number: 5000,
    contact_email: "avaliacao@exemplo.com",
    contact_phone: "21 88888-7777",
  });
  porId["9600"] = pedidoAvaliacao;
  servirNuvemshopMarketing(amb.rede, {
    pedidos: [pedidoAvaliacao],
    porId,
    checkouts: [checkout],
    clientes: [
      criarCliente({ email: "carrinho@exemplo.com", accepts_marketing: true }),
    ],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);

  const chamadasPorCiclo: number[] = [];
  for (let ciclo = 0; ciclo < 6; ciclo++) {
    const antes = amb.rede.chamadas.length;
    await rodarCiclo(amb.ctx);
    chamadasPorCiclo.push(amb.rede.chamadas.length - antes);
    if (ciclo === 0) {
      const restantes =
        amb.banco.um<{ total: number }>(
          "SELECT COUNT(*) AS total FROM avisos WHERE mensagem_id IS NULL AND situacao IN ('novo', 'falhou')",
        )?.total ?? 0;
      assert.ok(restantes > 0, "deve sobrar entrega para o próximo ciclo");
    }
    const rastreiosEnviados =
      amb.banco.um<{ total: number }>(
        "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'rastreio' AND situacao = 'enviado'",
      )?.total ?? 0;
    const avaliacoes = graph.mensagens.filter(
      (m) => m.corpo?.template?.name === "avaliacao_pedido",
    ).length;
    if (rastreiosEnviados === 25 && graph.marketing.length === 1 && avaliacoes === 1) {
      break;
    }
    amb.avancar(5 * 60_000);
  }

  assert.ok(
    chamadasPorCiclo.every((total) => total <= 45),
    `chamadas por ciclo: ${chamadasPorCiclo.join(", ")}`,
  );
  assert.equal(
    amb.banco.um<{ total: number }>(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'rastreio' AND situacao = 'enviado'",
    )?.total,
    25,
  );
  assert.equal(graph.marketing.length, 1);
  assert.equal(
    graph.marketing[0].corpo.template.name,
    "carrinho_abandonado_1_peca",
  );
  assert.equal(
    graph.mensagens.filter((m) => m.corpo?.template?.name === "avaliacao_pedido").length,
    1,
  );
  assert.equal(
    amb.banco.um<any>("SELECT situacao FROM avisos WHERE chave = 'checkout:850'")
      ?.situacao,
    "enviado",
  );
  assert.equal(
    amb.banco.um<any>(
      "SELECT situacao FROM avisos WHERE chave = 'pedido:9600:avaliacao'",
    )?.situacao,
    "enviado",
  );
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);
});
