import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { serieDaPeca, tipoDaPeca } from "../src/classificar.ts";

test("os 338 itens da lista de preços recebem o tipo certo", () => {
  const itens = JSON.parse(readFileSync(new URL("dados/precos.json", import.meta.url), "utf8"));
  assert.equal(itens.length, 338);
  assert.deepEqual(itens.filter((i: any) => tipoDaPeca(i.nome, i.link) !== i.tipo), []);
});

test("produto fora do padrão fica sem tipo", () => {
  for (const nome of ["Caneca Goku", "Chaveiro Samurai", ""]) assert.equal(tipoDaPeca(nome), null);
});

test("a série é o último trecho do nome", () => {
  assert.equal(serieDaPeca("Camiseta X - Y - Dragon Ball"), "Dragon Ball");
  assert.equal(serieDaPeca("Oversized Scorpion"), null);
});
