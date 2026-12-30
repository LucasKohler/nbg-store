import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { mandarResumo } from "../src/resumo.ts";
import { tratar } from "../src/index.ts";
import {
  criarAmbiente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  requisicaoTelegram,
  servirNuvemshop,
  servirTelegram,
} from "./apoio.ts";

type Ambiente = ReturnType<typeof criarAmbiente>;

async function comHistorico(
  amb: Ambiente,
  opcoes: {
    inicio?: string;
    cursor?: string;
    ultimoAlerta?: string | null;
  } = {},
) {
  const inicio = opcoes.inicio ?? "2026-12-19T12:00:00.000Z";
  const cursor = opcoes.cursor ?? "2026-12-20T11:50:00.000Z";
  const ultimoAlerta =
    opcoes.ultimoAlerta === undefined
      ? "2026-12-20T11:55:00.000Z"
      : opcoes.ultimoAlerta;
  await definirEstado(amb.banco, "cursor", cursor);
  await definirEstado(amb.banco, "inicio", inicio);
  if (ultimoAlerta !== null) await definirEstado(amb.banco, "ultimo_alerta", ultimoAlerta);
}

function cartoesTelegram(amb: Ambiente): any[] {
  return amb.rede
    .chamadasTelegram("sendMessage")
    .map((c) => c.corpo)
    .filter((c) => c?.reply_markup);
}

function totalAvisos(amb: Ambiente): number {
  return (
    amb.banco.um<{ total: number }>("SELECT COUNT(*) AS total FROM avisos")?.total ?? 0
  );
}

test("1. o mesmo pedido em vários ciclos gera um cartão", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  const nuvem = servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(nuvem.pedidos.length, 1);
  assert.equal(totalAvisos(amb), 1);
  assert.equal(cartoesTelegram(amb).length, 1);
  const cartao = cartoesTelegram(amb)[0];
  assert.match(cartao.text, /Rastreio · pedido #1042/);
});

test("2. pedido de marketplace ou origem desconhecida não gera cartão", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedidos = [
    criarPedido({
      id: 9001,
      number: 1042,
      origin: "shopee",
      channel: "shopee",
      fulfillment_orders: [criarEnvio()],
    }),
    criarPedido({
      id: 9002,
      number: 1043,
      origin: null,
      channel: null,
      fulfillment_orders: [criarEnvio({ id: 702 })],
    }),
    criarPedido({
      id: 9003,
      number: 1044,
      origin: "store",
      channel: "marketplace",
      fulfillment_orders: [criarEnvio({ id: 703 })],
    }),
  ];
  servirNuvemshop(amb.rede, { pedidos });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("3. pedido despachado sem código gera cartão quando o código aparece", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:50:00+0000",
    fulfillment_orders: [
      criarEnvio({
        tracking_info: null,
        updated_at: "2026-12-20T11:50:00+0000",
        fulfilled_at: "2026-12-20T11:50:00+0000",
        status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-20T11:50:00+0000" }],
      }),
    ],
  });
  const nuvem = servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
  assert.equal(totalAvisos(amb), 0);

  nuvem.pedidos = [
    criarPedido({
      updated_at: "2026-12-20T11:59:00+0000",
      fulfillment_orders: [
        criarEnvio({
          tracking_info: {
            code: "BR999888777",
            url: "https://rastreio.exemplo/BR999888777",
          },
          updated_at: "2026-12-20T11:59:00+0000",
          fulfilled_at: "2026-12-20T11:59:00+0000",
          status_history: [
            { to_status: "DISPATCHED", happened_at: "2026-12-20T11:59:00+0000" },
          ],
        }),
      ],
    }),
  ];
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  const cartoes = cartoesTelegram(amb);
  assert.equal(cartoes.length, 1);
  assert.equal(totalAvisos(amb), 1);
  const botoes = cartoes[0].reply_markup.inline_keyboard.flat();
  const url = botoes.find((b: any) => b.url)?.url ?? "";
  assert.match(decodeURIComponent(url), /BR999888777/);
});

test("4. pedido sai em dois pacotes e gera um cartão por código", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [
      criarEnvio({
        id: 701,
        tracking_info: { code: "BR111", url: "https://rastreio/BR111" },
      }),
      criarEnvio({
        id: 702,
        tracking_info: { code: "BR222", url: "https://rastreio/BR222" },
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const chaves = amb.banco
    .todos<{ chave: string }>("SELECT chave FROM avisos ORDER BY chave")
    .map((l) => l.chave);
  assert.deepEqual(chaves, ["fo:701:rastreio:BR111", "fo:702:rastreio:BR222"]);
  const cartoes = cartoesTelegram(amb);
  assert.equal(cartoes.length, 2);
});

test("5. Pix pago antes do horário do lembrete não gera cartão", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedidoPix = criarPedido({
    created_at: "2026-12-20T11:45:00+0000",
    updated_at: "2026-12-20T11:45:00+0000",
    payment_status: "pending",
    status: "open",
    payment_details: { method: "pix" },
    paid_at: null,
  });
  const nuvem = servirNuvemshop(amb.rede, { pedidos: [pedidoPix] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);

  nuvem.pedidos = [
    criarPedido({
      ...pedidoPix,
      payment_status: "paid",
      paid_at: "2026-12-20T12:10:00+0000",
      updated_at: "2026-12-20T12:10:00+0000",
    }),
  ];
  amb.definirAgora("2026-12-20T12:20:00Z");
  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("6. pedido pago há mais de 7 dias sem despacho gera um único alerta", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb, { ultimoAlerta: null });
  const pedido = criarPedido({
    created_at: "2026-12-12T09:00:00+0000",
    paid_at: "2026-12-12T10:00:00+0000",
    updated_at: "2026-12-18T10:00:00+0000",
    status: "open",
    payment_status: "paid",
    fulfillment_orders: [],
    fulfillments: [],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 1);
  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.chave, "pedido:9001:alerta48h");
  const cartoes = cartoesTelegram(amb);
  assert.equal(cartoes.length, 1);
  const botoes = cartoes[0].reply_markup.inline_keyboard.flat();
  assert.equal(botoes.length, 1);
  assert.equal(botoes[0].text, "Resolvido");
  assert.equal(botoes[0].url, undefined);
});

test("7. Nuvemshop fora do ar por uma hora não perde avisos na volta", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb, {
    cursor: "2026-12-20T11:50:00.000Z",
    inicio: "2026-12-19T12:00:00.000Z",
  });
  const pedido = criarPedido({
    updated_at: "2026-12-20T12:10:00+0000",
    fulfillment_orders: [
      criarEnvio({
        updated_at: "2026-12-20T12:10:00+0000",
        fulfilled_at: "2026-12-20T12:10:00+0000",
        status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-20T12:10:00+0000" }],
      }),
    ],
  });
  const nuvem = servirNuvemshop(amb.rede, {
    pedidos: [pedido],
    falhar: () => ({ status: 503, texto: "fora do ar" }),
  });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  assert.equal(totalAvisos(amb), 0);
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), "2026-12-20T11:50:00.000Z");

  nuvem.falhar = null;
  amb.definirAgora("2026-12-20T12:55:00Z");
  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 1);
  assert.equal(cartoesTelegram(amb).length, 1);
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), "2026-12-20T12:55:00.000Z");
});

test("8. quando o Telegram falha o cartão sai no ciclo seguinte", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede, { falharEnvio: true });

  await rodarCiclo(amb.ctx);

  let aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.mensagem_id, null);
  assert.equal(aviso.tentativas, 1);
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), "2026-12-20T12:00:00.000Z");

  telegram.falharEnvio = false;
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.mensagem_id, 500);
  assert.equal(telegram.enviados.length, 1);
});

test("9. ao tocar em Enviei o cartão mostra quem enviou e sai do resumo das 9h", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  const enviado = telegram.enviados[0];
  const botao = enviado.reply_markup.inline_keyboard
    .flat()
    .find((b: any) => b.callback_data);

  const update = {
    update_id: 1,
    callback_query: {
      id: "cb-1",
      from: { id: 42, first_name: "Fulano" },
      data: botao.callback_data,
      message: {
        message_id: 500,
        chat: { id: -1001234567890 },
        text: enviado.text,
      },
    },
  };
  const resposta = await tratar(
    requisicaoTelegram(update, "segredo-teste"),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);

  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.enviado_por, "Fulano");
  assert.equal(aviso.enviado_em, "2026-12-20T12:00:00.000Z");
  assert.equal(telegram.editados.length, 1);
  assert.match(telegram.editados[0].text, /Enviado por Fulano às 09:00$/);
  assert.deepEqual(telegram.editados[0].reply_markup.inline_keyboard, []);
  assert.equal(telegram.callbacks.length, 1);
  assert.equal(telegram.callbacks[0].callback_query_id, "cb-1");

  const segundo = {
    update_id: 2,
    callback_query: {
      id: "cb-2",
      from: { id: 43, first_name: "Beltrano" },
      data: botao.callback_data,
      message: {
        message_id: 500,
        chat: { id: -1001234567890 },
        text: telegram.editados[0].text,
      },
    },
  };
  await tratar(requisicaoTelegram(segundo, "segredo-teste"), amb.ctx);
  const depois = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(depois.enviado_por, "Fulano");
  assert.equal(depois.enviado_em, "2026-12-20T12:00:00.000Z");

  await mandarResumo(amb.ctx);
  const resumo = telegram.enviados.at(-1);
  assert.ok(resumo);
  assert.doesNotMatch(resumo.text, /#1042/);
});

test("10. POST /telegram sem o segredo ou de outro grupo é recusado", async () => {
  const amb = criarAmbiente();
  servirTelegram(amb.rede);
  const update = {
    update_id: 1,
    callback_query: {
      id: "cb-1",
      from: { id: 42, first_name: "Fulano" },
      data: "enviei:1",
      message: { message_id: 500, chat: { id: -1001234567890 }, text: "cartão" },
    },
  };

  const semSegredo = await tratar(requisicaoTelegram(update, null), amb.ctx);
  assert.equal(semSegredo.status, 401);
  const errado = await tratar(requisicaoTelegram(update, "outro"), amb.ctx);
  assert.equal(errado.status, 401);
  const outroGrupo = await tratar(
    requisicaoTelegram(
      {
        ...update,
        callback_query: {
          ...update.callback_query,
          message: { ...update.callback_query.message, chat: { id: -100999 } },
        },
      },
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(outroGrupo.status, 200);
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos"), null);
  assert.equal(amb.rede.chamadasTelegram("editMessageText").length, 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("11. nome com acento, & e emoji abre a mensagem correta no WhatsApp", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    contact_name: "João & 😀 Silva",
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const cartao = cartoesTelegram(amb)[0];
  const botoes = cartao.reply_markup.inline_keyboard.flat();
  const botaoWhats = botoes.find((b: any) => b.url);
  assert.ok(botaoWhats);
  const url = new URL(botaoWhats.url);
  assert.equal(url.origin + url.pathname, "https://wa.me/5521999998888");
  const texto = url.searchParams.get("text") ?? "";
  assert.match(texto, /Oi, João! Seu pedido 1042/);
  assert.match(texto, /Código: BR123456789/);
  assert.doesNotMatch(texto, /undefined/);
});

test("14. com ENTREGA=cartao nenhuma chamada é feita à Meta", async () => {
  const amb = criarAmbiente({ env: { ENTREGA: "cartao" } });
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(cartoesTelegram(amb).length, 1);
  for (const chamada of amb.rede.chamadas) {
    assert.ok(
      chamada.host === "api.nuvemshop.com.br" || chamada.host === "api.telegram.org",
      `chamada inesperada: ${chamada.url}`,
    );
    assert.doesNotMatch(chamada.url, /facebook|graph\.meta|whatsapp/i);
  }
});

test("28. sem segredos o ciclo não chama ninguém, não grava cursor nem conta erro; entradas recusam", async () => {
  const amb = criarAmbiente({
    env: {
      NUVEMSHOP_TOKEN: "",
      NUVEMSHOP_LOJA_ID: "",
      TELEGRAM_BOT_TOKEN: "",
      TELEGRAM_CHAT_ID: "",
      TELEGRAM_SEGREDO: "",
      URL_PUBLICA: "",
    },
  });

  await rodarCiclo(amb.ctx);

  assert.equal(amb.rede.chamadas.length, 0);
  assert.equal(amb.banco.todos("SELECT * FROM estado").length, 0);
  assert.equal(amb.banco.todos("SELECT * FROM avisos").length, 0);

  const resposta = await tratar(
    requisicaoTelegram({ update_id: 1 }, null),
    amb.ctx,
  );
  assert.equal(resposta.status, 401);
  assert.equal(amb.rede.chamadas.length, 0);
});

test("30. Nuvemshop 404 com Last page is 0 é tratado como lista vazia", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb, { ultimoAlerta: null });
  amb.rede.quando(
    (url) => url.hostname === "api.nuvemshop.com.br",
    () => ({ status: 404, texto: "Last page is 0" }),
  );
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), "2026-12-20T12:00:00.000Z");
  assert.equal((await lerEstadoBanco(amb.banco, "erros_seguidos")) ?? "0", "0");
});

test("primeira execução grava cursor e início e não gera avisos do passado", async () => {
  const amb = criarAmbiente();
  const pedidoPix = criarPedido({
    id: 9001,
    number: 1042,
    created_at: "2026-12-20T10:00:00+0000",
    updated_at: "2026-12-20T10:00:00+0000",
    payment_status: "pending",
    status: "open",
    payment_details: { method: "pix" },
    paid_at: null,
  });
  const pedidoAntigo = criarPedido({
    id: 9002,
    number: 1043,
    created_at: "2026-12-20T09:00:00+0000",
    paid_at: "2026-12-20T09:05:00+0000",
    updated_at: "2026-12-20T10:30:00+0000",
    fulfillment_orders: [
      criarEnvio({
        id: 702,
        updated_at: "2026-12-20T10:30:00+0000",
        fulfilled_at: "2026-12-20T10:30:00+0000",
        status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-20T10:30:00+0000" }],
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedidoPix, pedidoAntigo] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), "2026-12-20T12:00:00.000Z");
  assert.equal(await lerEstadoBanco(amb.banco, "inicio"), "2026-12-20T12:00:00.000Z");
});

test("primeira execução permite alerta de 7 dias de pedido pago antes do início", async () => {
  const amb = criarAmbiente();
  const pedido = criarPedido({
    created_at: "2026-12-12T09:00:00+0000",
    paid_at: "2026-12-12T10:00:00+0000",
    updated_at: "2026-12-18T10:00:00+0000",
    status: "open",
    payment_status: "paid",
    fulfillment_orders: [],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.ok(aviso);
  assert.equal(aviso.chave, "pedido:9001:alerta48h");
  assert.equal(cartoesTelegram(amb).length, 1);
});

test("despacho antigo em pedido alterado depois não gera cartão", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:58:00+0000",
    fulfillment_orders: [
      criarEnvio({
        updated_at: "2026-12-19T10:00:00+0000",
        fulfilled_at: "2026-12-19T10:00:00+0000",
        status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-19T10:00:00+0000" }],
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("despacho antigo sem status_history usa updated_at do envio", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:58:00+0000",
    fulfillment_orders: [
      criarEnvio({
        updated_at: "2026-12-19T10:00:00+0000",
        fulfilled_at: "2026-12-19T10:00:00+0000",
        status_history: null,
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(totalAvisos(amb), 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("log nunca expõe token, telefone, nome nem corpo de resposta", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const token = amb.env.TELEGRAM_BOT_TOKEN;
  amb.rede.quando(
    (url) => url.hostname === "api.telegram.org",
    () => ({
      erro: `falha https://api.telegram.org/bot${token}/sendMessage telefone=5521999998888 nome=Maria corpo=BR123456789`,
    }),
  );

  const registrado: string[] = [];
  const original = {
    log: console.log,
    error: console.error,
    warn: console.warn,
    info: console.info,
  };
  const capturar = (...args: unknown[]) => {
    registrado.push(
      args
        .map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : JSON.stringify(a)))
        .join(" "),
    );
  };
  console.log = capturar;
  console.error = capturar;
  console.warn = capturar;
  console.info = capturar;
  try {
    await rodarCiclo(amb.ctx);
  } finally {
    console.log = original.log;
    console.error = original.error;
    console.warn = original.warn;
    console.info = original.info;
  }

  const texto = registrado.join("\n");
  assert.doesNotMatch(texto, new RegExp(token));
  assert.doesNotMatch(texto, /5521999998888/);
  assert.doesNotMatch(texto, /Maria/);
  assert.doesNotMatch(texto, /BR123456789/);
});

test("três ciclos com erro avisam o grupo uma vez até voltar a funcionar", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const nuvem = servirNuvemshop(amb.rede, {
    pedidos: [],
    falhar: () => ({ status: 500, texto: "erro" }),
  });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.length, 0);
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.length, 1);
  assert.match(telegram.enviados[0].text, /3/);
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.length, 1);
  assert.equal(await lerEstadoBanco(amb.banco, "erros_seguidos"), "4");

  nuvem.falhar = null;
  await rodarCiclo(amb.ctx);
  assert.equal(await lerEstadoBanco(amb.banco, "erros_seguidos"), "0");
  assert.ok(await lerEstadoBanco(amb.banco, "ultimo_ciclo"));

  nuvem.falhar = () => ({ status: 500, texto: "erro" });
  await rodarCiclo(amb.ctx);
  await rodarCiclo(amb.ctx);
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.length, 2);
});

test("falha antiga não bloqueia avisos novos: ordena por tentativas e depois por criado_em", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  for (let i = 0; i < 10; i++) {
    amb.banco.executar(
      `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
       VALUES (?, 'rastreio', '1042', '9001', ?, ?, 'novo', 5, 0)`,
      `fo:999:rastreio:${i}`,
      "2026-12-20T09:00:00.000Z",
      "2026-12-20T09:00:00.000Z",
    );
  }
  amb.banco.executar(
    `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:BR123456789', 'rastreio', '1042', '9001', ?, ?, 'novo', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );

  await rodarCiclo(amb.ctx);

  const real = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = 'fo:701:rastreio:BR123456789'",
  );
  assert.ok(real.mensagem_id);
  assert.equal(telegram.enviados.length, 1);
});

test("aviso pendente vira descartado quando o pedido dá 404 na releitura", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  servirNuvemshop(amb.rede, { pedidos: [], porId: { "9001": null } });
  servirTelegram(amb.rede);
  amb.banco.executar(
    `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:BR123456789', 'rastreio', '1042', '9001', ?, ?, 'novo', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );

  await rodarCiclo(amb.ctx);

  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "descartado");
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});

test("aviso pix vira descartado se o pedido já foi pago na releitura", async () => {
  const amb = criarAmbiente();
  await comHistorico(amb);
  const pedidoPago = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    payment_status: "paid",
    payment_details: { method: "pix" },
    fulfillment_orders: [],
  });
  servirNuvemshop(amb.rede, { pedidos: [], porId: { "9001": pedidoPago } });
  servirTelegram(amb.rede);
  amb.banco.executar(
    `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
     VALUES ('pedido:9001:pix', 'pix', '1042', '9001', ?, ?, 'novo', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );

  await rodarCiclo(amb.ctx);

  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "descartado");
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
});
