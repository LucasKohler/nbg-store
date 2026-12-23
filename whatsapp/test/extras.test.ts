import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import {
  criarAmbiente,
  criarEnvio,
  criarPedido,
  definirEstado,
  servirNuvemshop,
  servirTelegram,
} from "./apoio.ts";

async function preparar(amb: ReturnType<typeof criarAmbiente>) {
  await definirEstado(amb.banco, "cursor", "2026-12-20T11:50:00.000Z");
  await definirEstado(amb.banco, "inicio", "2026-12-19T12:00:00.000Z");
  await definirEstado(amb.banco, "ultimo_alerta", "2026-12-20T11:55:00.000Z");
}

test("cartão mostra até dois produtos e +N", async () => {
  const amb = criarAmbiente();
  await preparar(amb);
  const pedido = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    products: [{ name: "Camiseta A" }, { name: "Moletom B" }, { name: "Boné C" }, { name: "Meia D" }],
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const texto: string = telegram.enviados[0].text;
  assert.match(texto, /Maria · Camiseta A, Moletom B \+2/);
});

test("sem telefone válido o cartão fica sem WhatsApp e avisa para usar o e-mail", async () => {
  const amb = criarAmbiente();
  await preparar(amb);
  const pedido = criarPedido({
    contact_phone: "123",
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const cartao = telegram.enviados[0];
  assert.match(cartao.text, /sem telefone, use o e-mail/);
  const botoes = cartao.reply_markup.inline_keyboard.flat();
  assert.equal(botoes.some((b: any) => b.url), false);
  assert.equal(botoes.length, 1);
  assert.equal(botoes[0].text, "Enviei");
});

test("nome com surrogate solto não derruba o link do WhatsApp", async () => {
  const amb = criarAmbiente();
  await preparar(amb);
  const pedido = criarPedido({
    contact_name: "Ana \uD83D",
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  const cartao = telegram.enviados[0];
  const botaoWhats = cartao.reply_markup.inline_keyboard
    .flat()
    .find((b: any) => b.url);
  assert.ok(botaoWhats);
  const url = new URL(botaoWhats.url);
  assert.equal(url.searchParams.get("text")?.includes("Ana"), true);
});

test("Pix usa valor em pt-BR e método sem diferenciar maiúsculas", async () => {
  const amb = criarAmbiente();
  await preparar(amb);
  const pedido = criarPedido({
    created_at: "2026-12-20T11:20:00+0000",
    updated_at: "2026-12-20T11:55:00+0000",
    payment_status: "pending",
    status: "open",
    payment_details: { method: "PIX" },
    total: "5400.00",
    paid_at: null,
    fulfillment_orders: [],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);

  assert.equal(telegram.enviados.length, 1);
  const botaoWhats = telegram.enviados[0].reply_markup.inline_keyboard
    .flat()
    .find((b: any) => b.url);
  const texto = new URL(botaoWhats.url).searchParams.get("text") ?? "";
  assert.match(texto, /R\$ 5\.400,00/);
});
