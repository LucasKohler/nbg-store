import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const texto = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
const { vars } = JSON.parse(texto.replace(/^\s*\/\/.*$/gm, ""));

test("publicar não desliga o login: ACCESS_TIME preenchido e ACCESS_AUD fora de vars", () => {
  assert.match(vars.ACCESS_TIME ?? "", /^[a-z0-9-]+\.cloudflareaccess\.com$/);
  // Declarado em vars, mesmo vazio, apagaria o valor gravado com `wrangler secret put`.
  assert.equal("ACCESS_AUD" in vars, false);
  assert.equal("ACCESS_AUD_MCP" in vars, false);
});
