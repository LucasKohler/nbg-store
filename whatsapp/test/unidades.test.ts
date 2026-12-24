import test from "node:test";
import assert from "node:assert/strict";
import { avisosDoPedido } from "../src/avisos.ts";
import { normalizarTelefone } from "../src/telefone.ts";
import { configDeAmbiente } from "../src/config.ts";
import { criarEnvio, criarPedido, ENV_PADRAO } from "./apoio.ts";

const config = configDeAmbiente(ENV_PADRAO);
const agora = new Date("2026-12-20T12:00:00Z");

test("normaliza telefone brasileiro para o formato internacional", () => {
  assert.equal(normalizarTelefone("21 99999-8888"), "5521999998888");
  assert.equal(normalizarTelefone("021 99999-8888"), "5521999998888");
  assert.equal(normalizarTelefone("+55 21 99999-8888"), "5521999998888");
  assert.equal(normalizarTelefone("5521999998888"), "5521999998888");
  assert.equal(normalizarTelefone("00021999998888"), "5521999998888");
  assert.equal(normalizarTelefone("12345"), null);
  assert.equal(normalizarTelefone(""), null);
  assert.equal(normalizarTelefone(null), null);
});

test("motoboy gera aviso de motoboy mesmo com código e não gera rastreio", () => {
  const pedido = criarPedido({
    fulfillment_orders: [
      criarEnvio({
        shipping: {
          type: "ship",
          carrier: { name: "Lalamove" },
          option: { name: "Lalamove - Motoboy" },
        },
        tracking_info: { code: "CODIGO", url: "https://rastreio/CODIGO" },
      }),
    ],
  });

  const avisos = avisosDoPedido(pedido, config, agora);

  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, "motoboy");
  assert.equal(avisos[0].chave, "fo:701:motoboy");
  assert.match(avisos[0].texto, /saiu com o entregador/);
});

test("aceita envios em fulfillments e retirada em pickup READY_FOR_PICKUP", () => {
  const pedido = criarPedido({
    fulfillment_orders: [],
    fulfillments: [
      criarEnvio({
        id: 777,
        status: "READY_FOR_PICKUP",
        shipping: { type: "pickup", carrier: null, option: { name: "Retirada" } },
        tracking_info: null,
      }),
    ],
  });

  const avisos = avisosDoPedido(pedido, config, agora);

  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, "retirada");
  assert.equal(avisos[0].chave, "fo:777:retirada");
  assert.match(avisos[0].texto, /pronto para retirada em Nova Iguaçu/);
});

test("rastreio sem link sai sem a frase do link e sem undefined", () => {
  const pedido = criarPedido({
    fulfillment_orders: [
      criarEnvio({ tracking_info: { code: "BR555", url: "" } }),
    ],
  });

  const avisos = avisosDoPedido(pedido, config, agora);

  assert.equal(avisos.length, 1);
  assert.match(avisos[0].texto, /Código: BR555/);
  assert.doesNotMatch(avisos[0].texto, /Acompanhe aqui/);
  assert.doesNotMatch(avisos[0].texto, /undefined/);
});

test("alerta de 7 dias ignora pedido só de retirada e pedido já despachado", () => {
  const base = criarPedido({
    created_at: "2026-12-12T09:00:00+0000",
    paid_at: "2026-12-12T10:00:00+0000",
    status: "open",
    payment_status: "paid",
  });
  const soRetirada = {
    ...base,
    fulfillment_orders: [
      criarEnvio({
        status: "READY_FOR_PICKUP",
        shipping: { type: "pickup", carrier: null, option: { name: "Retirada" } },
      }),
    ],
  };
  const jaDespachado = {
    ...base,
    fulfillment_orders: [criarEnvio({ status: "DELIVERED" })],
  };
  const semEnvio = { ...base, fulfillment_orders: [], fulfillments: [] };
  const pendente = {
    ...base,
    fulfillment_orders: [criarEnvio({ status: "READY_FOR_SHIPMENT" })],
  };

  assert.equal(avisosDoPedido(soRetirada, config, agora).some((a) => a.tipo === "alerta48h"), false);
  assert.equal(avisosDoPedido(jaDespachado, config, agora).some((a) => a.tipo === "alerta48h"), false);
  assert.equal(avisosDoPedido(semEnvio, config, agora).some((a) => a.tipo === "alerta48h"), true);
  assert.equal(avisosDoPedido(pendente, config, agora).some((a) => a.tipo === "alerta48h"), true);
});

test("lembrete de Pix respeita a validade configurada e o pagamento", () => {
  function pedidoPix(criadoMinAtras: number, extra: Record<string, unknown> = {}) {
    const criado = new Date(agora.getTime() - criadoMinAtras * 60_000);
    const iso = criado.toISOString().replace(".000Z", "+0000");
    return criarPedido({
      created_at: iso,
      updated_at: iso,
      payment_status: "pending",
      status: "open",
      payment_details: { method: "PIX" },
      paid_at: null,
      ...extra,
    });
  }

  const cfg1440 = configDeAmbiente({ ...ENV_PADRAO, PIX_VALIDADE_MIN: "1440" });
  assert.equal(avisosDoPedido(pedidoPix(29), cfg1440, agora).some((a) => a.tipo === "pix"), false);
  assert.equal(avisosDoPedido(pedidoPix(30), cfg1440, agora).some((a) => a.tipo === "pix"), true);
  assert.equal(
    avisosDoPedido(pedidoPix(60, { payment_status: "paid" }), cfg1440, agora).some(
      (a) => a.tipo === "pix",
    ),
    false,
  );
  assert.equal(
    avisosDoPedido(pedidoPix(60, { cancelled_at: "2026-12-20T11:55:00+0000" }), cfg1440, agora).some(
      (a) => a.tipo === "pix",
    ),
    false,
  );

  const cfg60 = configDeAmbiente({ ...ENV_PADRAO, PIX_VALIDADE_MIN: "60" });
  assert.equal(avisosDoPedido(pedidoPix(44), cfg60, agora).some((a) => a.tipo === "pix"), false);
  assert.equal(avisosDoPedido(pedidoPix(45), cfg60, agora).some((a) => a.tipo === "pix"), true);
  assert.equal(avisosDoPedido(pedidoPix(60), cfg60, agora).some((a) => a.tipo === "pix"), false);

  const cfg30 = configDeAmbiente({ ...ENV_PADRAO, PIX_VALIDADE_MIN: "30" });
  assert.equal(avisosDoPedido(pedidoPix(14), cfg30, agora).some((a) => a.tipo === "pix"), false);
  assert.equal(avisosDoPedido(pedidoPix(15), cfg30, agora).some((a) => a.tipo === "pix"), true);

  const cfg29 = configDeAmbiente({ ...ENV_PADRAO, PIX_VALIDADE_MIN: "29" });
  assert.equal(avisosDoPedido(pedidoPix(20), cfg29, agora).some((a) => a.tipo === "pix"), false);
});

test("alerta de 7 dias: pago há 6 dias não alerta, há 8 dias alerta", () => {
  const alerta = (dias: number) =>
    avisosDoPedido(
      criarPedido({
        paid_at: new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000).toISOString(),
        fulfillment_orders: [],
      }),
      config,
      agora,
    ).some((a) => a.tipo === "alerta48h");

  assert.equal(alerta(6), false);
  assert.equal(alerta(8), true);
});
