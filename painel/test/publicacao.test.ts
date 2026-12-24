import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const arquivo = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");

test("publicar não desliga o login: ACCESS_TIME preenchido e ACCESS_AUD fora do arquivo", () => {
  assert.match(arquivo, /"ACCESS_TIME": "[a-z0-9-]+\.cloudflareaccess\.com"/);
  // Declarado em vars, mesmo vazio, apagaria o valor gravado com `wrangler secret put`.
  assert.doesNotMatch(arquivo, /"ACCESS_AUD"/);
});
