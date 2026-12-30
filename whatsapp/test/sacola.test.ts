import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { tratar } from "../src/index.ts";
import { gastoMarketingMes, TEXTO_SAIDA } from "../src/marketing.ts";
import type { Contexto } from "../src/tipos.ts";
import {
  criarAmbiente,
  criarCliente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  requisicaoMeta,
  servirNuvemshopMarketing,
  servirTelegram,
  type Chamada,
} from "./apoio.ts";

const ENV_SACOLA = {
  ENTREGA: "meta",
  META_TOKEN: "token-meta-teste",
  META_APP_SECRET: "segredo-app-teste",
  META_VERIFY_TOKEN: "verify-teste",
  META_PHONE_NUMBER_ID: "123456789",
  AVISOS_AUTOMATICOS:
    "rastreio,motoboy,retirada,pix,cupom_sacola,sacola",
  MODELO_SEM_CUPOM: "sacola_sem_cupom",
  SACOLA_TELEFONES: "",
};

const ORIGEM = "https://www.nbgstore.com.br";
const CODIGO = "ABCDEFGH2345";
const TELEFONE = "5521999998888";

type Ambiente = ReturnType<typeof criarAmbiente>;

function requisicaoSacola(
  corpo: unknown,
  opcoes: {
    origem?: string | null;
    method?: string;
    ip?: string;
    texto?: string;
  } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "text/plain",
    "CF-Connecting-IP": opcoes.ip ?? "203.0.113.10",
  };
  if (opcoes.origem !== null) {
    headers.Origin = opcoes.origem ?? ORIGEM;
  }
  const body = opcoes.texto ?? JSON.stringify(corpo);
  return new Request("https://worker.exemplo/sacola", {
    method: opcoes.method ?? "POST",
    headers,
    body: opcoes.method === "OPTIONS" ? undefined : body,
  });
}

async function postarSacola(
  amb: Ambiente,
  corpo: unknown,
  opcoes: Parameters<typeof requisicaoSacola>[1] = {},
): Promise<Response> {
  return tratar(requisicaoSacola(corpo, opcoes), amb.ctx);
}

function ambienteSacola(
  env: Record<string, string | undefined> = {},
  opcoes: {
    limitar?: Parameters<typeof criarAmbiente>[0]["limitar"];
    limitarGeral?: Parameters<typeof criarAmbiente>[0]["limitarGeral"];
  } = {},
) {
  return criarAmbiente({
    env: { ...ENV_SACOLA, ...env },
    limitar: opcoes.limitar ?? (async () => ({ success: true })),
    limitarGeral: opcoes.limitarGeral ?? (async () => ({ success: true })),
  });
}

function dataBrasilia(data: Date): string {
  return new Date(data.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function prepararCiclo(amb: Ambiente): Promise<void> {
  const agora = amb.ctx.agora();
  await definirEstado(
    amb.banco,
    "cursor",
    new Date(agora.getTime() - 10 * 60_000).toISOString(),
  );
  await definirEstado(amb.banco, "inicio", "2026-12-19T00:00:00.000Z");
  await definirEstado(
    amb.banco,
    "ultimo_alerta",
    new Date(agora.getTime() - 5 * 60_000).toISOString(),
  );
  await definirEstado(
    amb.banco,
    "ultimo_carrinho",
    new Date(agora.getTime() - 16 * 60_000).toISOString(),
  );
  await definirEstado(amb.banco, "ultima_avaliacao", dataBrasilia(agora));
}

function inserirSacola(amb: Ambiente, dados: Record<string, unknown> = {}): void {
  const agora = amb.ctx.agora();
  const criada =
    dados.criada_em ??
    new Date(agora.getTime() - 4 * 60 * 60_000).toISOString();
  const mudou =
    dados.mudou_em ??
    new Date(agora.getTime() - 3 * 60 * 60_000).toISOString();
  amb.banco.executar(
    `INSERT INTO sacolas
       (codigo, origem, telefone, nome, itens, pecas, criada_em, mudou_em,
        ligada_em, lembrete_em, cupom_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    String(dados.codigo ?? CODIGO),
    String(dados.origem ?? "janelinha"),
    dados.telefone === undefined ? TELEFONE : dados.telefone,
    dados.nome === undefined ? "Maria" : dados.nome,
    String(
      dados.itens ??
        JSON.stringify([{ nome: "Oversized Scorpion P", quantidade: 1 }]),
    ),
    Number(dados.pecas ?? 1),
    String(criada),
    String(mudou),
    dados.ligada_em ?? null,
    dados.lembrete_em ?? null,
    dados.cupom_em ?? null,
  );
}

function servirGraph(amb: Ambiente) {
  const estado = {
    chamadas: [] as any[],
    mensagens: [] as any[],
    marketing: [] as any[],
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init, corpo, chamada) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      const registro = {
        url: url.toString(),
        metodo,
        caminho: url.pathname,
        corpo,
        cabecalhos: chamada.cabecalhos,
      };
      estado.chamadas.push(registro);
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        estado.mensagens.push(registro);
      }
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        estado.marketing.push(registro);
      }
      if (metodo === "POST" && url.pathname.endsWith("/messages")) {
        return {
          json: {
            messages: [{ id: `wamid.msg-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      if (metodo === "POST" && url.pathname.endsWith("/marketing_messages")) {
        return {
          json: {
            messages: [{ id: `wamid.mkt-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  return estado;
}

function prepararSacola(
  amb: Ambiente,
  opcoes: {
    pedidos?: ReturnType<typeof criarPedido>[];
    clientes?: ReturnType<typeof criarCliente>[];
  } = {},
) {
  const nuvemshop = servirNuvemshopMarketing(amb.rede, {
    pedidos: opcoes.pedidos ?? [],
    clientes: opcoes.clientes ?? [],
    checkouts: [],
  });
  const graph = servirGraph(amb);
  const telegram = servirTelegram(amb.rede);
  return { graph, nuvemshop, telegram };
}

function parametrosBody(corpo: any): string[] {
  const componentes = corpo?.template?.components ?? [];
  const body = componentes.find((c: any) => c.type === "body");
  return (body?.parameters ?? []).map((p: any) => String(p.text ?? ""));
}

function botoes(corpo: any): any[] {
  return (corpo?.template?.components ?? []).filter(
    (c: any) => c.type === "button",
  );
}

// Entrada

test("sacola: outra origem responde 403 sem CORS", async () => {
  const amb = ambienteSacola();
  const resposta = await postarSacola(
    amb,
    { codigo: CODIGO, origem: "janelinha", itens: [] },
    { origem: "https://outra-loja.com" },
  );
  assert.equal(resposta.status, 403);
  assert.equal(resposta.headers.get("access-control-allow-origin"), null);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );

  const semOrigem = await postarSacola(
    amb,
    { codigo: CODIGO, origem: "janelinha", itens: [] },
    { origem: null },
  );
  assert.equal(semOrigem.status, 403);

  const preflight = await tratar(
    requisicaoSacola(null, { method: "OPTIONS", origem: "https://outra-loja.com" }),
    amb.ctx,
  );
  assert.equal(preflight.status, 403);
});

test("sacola: OPTIONS da origem permitida responde 204 com CORS", async () => {
  const amb = ambienteSacola();
  const resposta = await tratar(
    requisicaoSacola(null, { method: "OPTIONS" }),
    amb.ctx,
  );
  assert.equal(resposta.status, 204);
  assert.equal(resposta.headers.get("access-control-allow-origin"), ORIGEM);
  assert.equal(await resposta.text(), "");
});

test("sacola: corpo acima de 4 KB pelo tamanho real responde 413", async () => {
  const amb = ambienteSacola();
  const grande = JSON.stringify({
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "x".repeat(5000), quantidade: 1 }],
  });
  const resposta = await postarSacola(amb, null, { texto: grande });
  assert.equal(resposta.status, 413);
  assert.equal(resposta.headers.get("access-control-allow-origin"), ORIGEM);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: limite estourado por CF-Connecting-IP responde 429 e sem limitador 503", async () => {
  const chaves: string[] = [];
  const amb = ambienteSacola(
    {},
    {
      limitar: async (chave: string) => {
        chaves.push(chave);
        return { success: false };
      },
    },
  );
  const resposta = await postarSacola(
    amb,
    {
      codigo: CODIGO,
      origem: "janelinha",
      itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
    },
    { ip: "198.51.100.7" },
  );
  assert.equal(resposta.status, 429);
  assert.deepEqual(chaves, ["198.51.100.7"]);

  const semLimitador = criarAmbiente({ env: { ...ENV_SACOLA } });
  const respostaSem = await postarSacola(semLimitador, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(respostaSem.status, 503);
  assert.equal(
    semLimitador.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: recursos desligados por origem respondem 204 sem gravar nem consultar Nuvemshop", async () => {
  const amb = ambienteSacola({
    AVISOS_AUTOMATICOS: "rastreio,pix,cupom_sacola",
  });
  const { nuvemshop } = prepararSacola(amb, {
    clientes: [
      criarCliente({ email: "maria@exemplo.com", phone: "5521999998888" }),
    ],
  });
  const janelinha = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(janelinha.status, 204);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    1,
  );

  const codigoCadastro = "ABCDEFGH2346";
  const cadastro = await postarSacola(amb, {
    codigo: codigoCadastro,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(cadastro.status, 204);
  assert.equal(
    amb.banco.um(
      "SELECT COUNT(*) AS total FROM sacolas WHERE codigo = ?",
      codigoCadastro,
    )?.total,
    0,
  );
  assert.equal(
    amb.rede.chamadasEm("api.nuvemshop.com.br").length,
    0,
    nuvemshop ? "não deve consultar clientes com recurso desligado" : "",
  );
});

test("sacola: código inválido, itens acima de 30 e quantidade fora de 1 a 99 não gravam", async () => {
  const amb = ambienteSacola();
  const invalidos = [
    { codigo: "ABCDEFGH234", origem: "janelinha", itens: [] },
    { codigo: "ABCDEFGHI234", origem: "janelinha", itens: [] },
    { codigo: "ABCDEFGH0123", origem: "janelinha", itens: [] },
    {
      codigo: CODIGO,
      origem: "janelinha",
      itens: Array.from({ length: 31 }, () => ({
        nome: "Peça",
        quantidade: 1,
      })),
    },
    {
      codigo: CODIGO,
      origem: "janelinha",
      itens: [{ nome: "Peça", quantidade: 0 }],
    },
    {
      codigo: CODIGO,
      origem: "janelinha",
      itens: [{ nome: "Peça", quantidade: 100 }],
    },
    {
      codigo: CODIGO,
      origem: "janelinha",
      itens: [{ nome: "Peça", quantidade: 1.5 }],
    },
  ];
  for (const corpo of invalidos) {
    const resposta = await postarSacola(amb, corpo);
    assert.equal(resposta.status, 204);
  }
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: janelinha ignora telefone, e-mail e nome vindos do corpo e guarda itens e peças", async () => {
  const amb = ambienteSacola();
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    telefone: "21999998888",
    email: "maria@exemplo.com",
    nome: "  Maria   \n Silva  ",
    itens: [
      { nome: "  Oversized   Scorpion P ", quantidade: 2 },
      { nome: "Moletom Y", quantidade: 1 },
    ],
  });
  assert.equal(resposta.status, 204);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.ok(sacola);
  assert.equal(sacola.origem, "janelinha");
  assert.equal(sacola.telefone, null);
  assert.equal(sacola.nome, null);
  assert.equal(sacola.pecas, 3);
  assert.deepEqual(JSON.parse(sacola.itens), [
    { nome: "Oversized Scorpion P", quantidade: 2 },
    { nome: "Moletom Y", quantidade: 1 },
  ]);
  assert.ok(sacola.criada_em);
  assert.ok(sacola.mudou_em);
});

test("sacola: nome com link é descartado e a sacola segue", async () => {
  const amb = ambienteSacola();
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    nome: "http://spam.example",
    itens: [
      { nome: "https://spam.example", quantidade: 1 },
      { nome: "Moletom Y", quantidade: 1 },
    ],
  });
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.ok(sacola);
  assert.equal(sacola.nome, null);
  assert.equal(sacola.pecas, 2);
  const itens = JSON.parse(sacola.itens);
  assert.equal(itens[0].nome, "");
  assert.equal(itens[1].nome, "Moletom Y");
});

test("sacola: código existente da mesma origem só muda itens, peças e mudou_em", async () => {
  const amb = ambienteSacola();
  amb.banco.executar(
    `INSERT INTO sacolas
       (codigo, origem, telefone, nome, itens, pecas, criada_em, mudou_em,
        ligada_em, lembrete_em, cupom_em)
     VALUES (?, 'janelinha', '5521999998888', 'Maria',
             '[{"nome":"Antigo","quantidade":1}]', 1,
             '2026-12-20T08:00:00.000Z', '2026-12-20T08:00:00.000Z',
             '2026-12-20T08:30:00.000Z', '2026-12-20T09:00:00.000Z', null)`,
    CODIGO,
  );
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    telefone: "21988887777",
    itens: [{ nome: "Novo", quantidade: 2 }],
  });
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.pecas, 2);
  assert.deepEqual(JSON.parse(sacola.itens), [
    { nome: "Novo", quantidade: 2 },
  ]);
  assert.equal(sacola.telefone, "5521999998888");
  assert.equal(sacola.nome, "Maria");
  assert.equal(sacola.criada_em, "2026-12-20T08:00:00.000Z");
  assert.equal(sacola.ligada_em, "2026-12-20T08:30:00.000Z");
  assert.equal(sacola.lembrete_em, "2026-12-20T09:00:00.000Z");
  assert.notEqual(sacola.mudou_em, "2026-12-20T08:00:00.000Z");
});

test("sacola: código existente de outra origem não é alterado", async () => {
  const amb = ambienteSacola();
  inserirSacola(amb, { origem: "janelinha", nome: "Maria" });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Moletom Y", quantidade: 3 }],
  });
  assert.equal(resposta.status, 204);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.origem, "janelinha");
  assert.equal(sacola.pecas, 1);
});

test("sacola: cadastro que não bate com e-mail e telefone do mesmo cliente não grava", async () => {
  const amb = ambienteSacola();
  prepararSacola(amb, {
    clientes: [
      criarCliente({
        name: "Maria Silva",
        email: "maria@exemplo.com",
        phone: "5521988887777",
      }),
    ],
  });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(resposta.status, 204);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: falha da Nuvemshop no cadastro responde 204 sem gravar", async () => {
  const amb = ambienteSacola();
  const { nuvemshop } = prepararSacola(amb);
  nuvemshop.falhar = () => ({ status: 500, json: { error: "falhou" } });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(resposta.status, 204);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: cadastro válido guarda telefone e primeiro nome do cadastro", async () => {
  const amb = ambienteSacola();
  prepararSacola(amb, {
    clientes: [
      criarCliente({
        name: "Maria Silva",
        email: "maria@exemplo.com",
        phone: "21 99999-8888",
      }),
    ],
  });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "Maria@Exemplo.com",
    telefone: "21999998888",
    telefoneIgnorado: "x",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(resposta.status, 204);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.ok(sacola);
  assert.equal(sacola.origem, "cadastro");
  assert.equal(sacola.telefone, "5521999998888");
  assert.equal(sacola.nome, "Maria");
  assert.equal(sacola.pecas, 1);
  const clientes = amb.rede
    .chamadasEm("api.nuvemshop.com.br")
    .filter((c) => c.caminho.endsWith("/customers"));
  assert.equal(clientes.length, 1);
  assert.equal(new URL(clientes[0].url).searchParams.get("email"), "maria@exemplo.com");
});

test("sacola: novo cadastro do mesmo telefone substitui anterior ainda sem lembrete", async () => {
  const amb = ambienteSacola();
  prepararSacola(amb, {
    clientes: [
      criarCliente({
        name: "Maria Silva",
        email: "maria@exemplo.com",
        phone: "5521999998888",
      }),
    ],
  });
  const codigoAntigo = "ABCDEFGH2346";
  const codigoLembrete = "ABCDEFGH2347";
  await postarSacola(amb, {
    codigo: codigoAntigo,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça A", quantidade: 1 }],
  });
  inserirSacola(amb, {
    codigo: codigoLembrete,
    origem: "cadastro",
    telefone: TELEFONE,
    lembrete_em: "2026-12-20T09:00:00.000Z",
  });
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça B", quantidade: 1 }],
  });
  assert.equal(
    amb.banco.um(
      "SELECT 1 AS x FROM sacolas WHERE codigo = ?",
      codigoAntigo,
    ),
    null,
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = ?", CODIGO),
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = ?", codigoLembrete),
  );
});

test("sacola: esvaziou atualiza existente para 0 peças e não cria código novo", async () => {
  const amb = ambienteSacola();
  inserirSacola(amb, { origem: "janelinha" });
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [],
  });
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.pecas, 0);
  assert.deepEqual(JSON.parse(sacola.itens), []);

  const codigoNovo = "ABCDEFGH2346";
  await postarSacola(amb, {
    codigo: codigoNovo,
    origem: "janelinha",
    itens: [],
  });
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = ?", codigoNovo),
    null,
  );
});

// Lembrete

test("sacola: lembrete enviado no ciclo pela Meta, grava custo e marca lembrete_em", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  inserirSacola(amb);
  const { graph } = prepararSacola(amb);

  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  const envio = graph.marketing[0];
  assert.equal(
    envio.caminho,
    `/v27.0/${ENV_SACOLA.META_PHONE_NUMBER_ID}/marketing_messages`,
  );
  assert.equal(envio.corpo.to, TELEFONE);
  assert.equal(envio.corpo.template.name, "carrinho_abandonado_1_peca");
  assert.deepEqual(parametrosBody(envio.corpo), [
    "Maria",
    "Oversized Scorpion P",
  ]);
  const listaBotoes = botoes(envio.corpo);
  const botaoUrl = listaBotoes.find((b: any) => String(b.index) === "0");
  assert.equal(botaoUrl.parameters[0].text, "comprar/");
  const botaoSair = listaBotoes.find((b: any) => String(b.index) === "1");
  assert.equal(
    botaoSair.parameters.find((p: any) => p.payload !== undefined)?.payload,
    "SAIR",
  );
  const aviso = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.ok(aviso);
  assert.equal(aviso.tipo, "sacola");
  assert.equal(aviso.pedido, CODIGO);
  assert.equal(aviso.origem_id, CODIGO);
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.telefone, TELEFONE);
  assert.ok(Math.abs(Number(aviso.custo) - 0.3217) < 1e-6);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.ok(sacola.lembrete_em);
});

test("sacola: ciclos repetidos enviam uma vez só", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  inserirSacola(amb);
  const { graph } = prepararSacola(amb);

  await rodarCiclo(amb.ctx);
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 1);
  assert.equal(
    amb.banco.um(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'sacola'",
    )?.total,
    1,
  );
});

test("sacola: pessoa pediu SAIR não recebe lembrete", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  inserirSacola(amb);
  amb.banco.executar(
    "INSERT INTO preferencias (telefone, saiu_em) VALUES (?, ?)",
    TELEFONE,
    amb.ctx.agora().toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);
});

test("sacola: comprou depois de criada_em não recebe lembrete", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  inserirSacola(amb, {
    criada_em: new Date(agora.getTime() - 4 * 60 * 60_000).toISOString(),
  });
  const pedido = criarPedido({
    id: 9100,
    number: 1100,
    status: "open",
    payment_status: "paid",
    contact_phone: "21 99999-8888",
    created_at: new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    paid_at: new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    updated_at: new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
  });
  const { graph } = prepararSacola(amb, { pedidos: [pedido] });
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);
});

test("sacola: pedido cancelado depois de criada_em não impede o lembrete", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  inserirSacola(amb);
  const pedido = criarPedido({
    id: 9101,
    number: 1101,
    status: "cancelled",
    payment_status: "paid",
    contact_phone: "21 99999-8888",
    created_at: new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    updated_at: new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
  });
  const { graph } = prepararSacola(amb, { pedidos: [pedido] });
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
});

test("sacola: oferta nas últimas 48 h bloqueia nos dois sentidos, inclusive custo 0", async () => {
  const casos = ["sacola", "carrinho"];
  for (const tipo of casos) {
    const amb = ambienteSacola();
    await prepararCiclo(amb);
    inserirSacola(amb);
    const agora = amb.ctx.agora();
    amb.banco.executar(
      `INSERT INTO avisos
         (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
          tentativas, custo, telefone, enviado_em, enviado_por)
       VALUES (?, ?, '1', '1', ?, ?, 'enviado', 0, 0, ?, ?, 'automatico')`,
      `anterior:${tipo}`,
      tipo,
      new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
      new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
      TELEFONE,
      new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    );
    const { graph } = prepararSacola(amb);
    await rodarCiclo(amb.ctx);
    assert.equal(graph.marketing.length, 0, `${tipo} recente deveria bloquear`);
    assert.equal(graph.mensagens.length, 0);
  }

  const amb = ambienteSacola();
  await prepararCiclo(amb);
  inserirSacola(amb);
  const agora = amb.ctx.agora();
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
        tentativas, custo, telefone, enviado_em, enviado_por)
     VALUES ('antigo', 'carrinho', '1', '1', ?, ?, 'enviado', 0, 0, ?, ?, 'automatico')`,
    new Date(agora.getTime() - 49 * 60 * 60_000).toISOString(),
    new Date(agora.getTime() - 49 * 60 * 60_000).toISOString(),
    TELEFONE,
    new Date(agora.getTime() - 49 * 60 * 60_000).toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
});

test("sacola: cliente conhecido recebe no máximo 1 lembrete a cada 30 dias, mesmo com sacola nova", async () => {
  for (const [dias, origem, esperado] of [
    [29, "cadastro", 0],
    [31, "cadastro", 1],
    [29, "janelinha", 1],
  ] as const) {
    const amb = ambienteSacola();
    await prepararCiclo(amb);
    inserirSacola(amb, { origem });
    const quando = new Date(amb.ctx.agora().getTime() - dias * 24 * 60 * 60_000).toISOString();
    amb.banco.executar(
      `INSERT INTO avisos
         (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
          tentativas, custo, telefone, enviado_em, enviado_por)
       VALUES ('sacola:ANTERIOR', 'sacola', '1', '1', ?, ?, 'lido', 0, 0, ?, ?, 'automatico')`,
      quando,
      quando,
      TELEFONE,
      quando,
    );
    const { graph } = prepararSacola(amb);
    await rodarCiclo(amb.ctx);
    assert.equal(graph.marketing.length, esperado, `${origem} depois de ${dias} dias`);
  }
});

test("sacola: fora do horário, menos de 2 h e mais de 24 h não enviam", async () => {
  const foraHorario = ambienteSacola();
  foraHorario.definirAgora("2026-12-21T00:00:00Z"); // 21h em Brasília
  await prepararCiclo(foraHorario);
  inserirSacola(foraHorario);
  const graphFora = prepararSacola(foraHorario).graph;
  await rodarCiclo(foraHorario.ctx);
  assert.equal(graphFora.marketing.length, 0);

  const menosDuas = ambienteSacola();
  await prepararCiclo(menosDuas);
  const agora = menosDuas.ctx.agora();
  inserirSacola(menosDuas, {
    mudou_em: new Date(agora.getTime() - 60 * 60_000).toISOString(),
  });
  const graphMenos = prepararSacola(menosDuas).graph;
  await rodarCiclo(menosDuas.ctx);
  assert.equal(graphMenos.marketing.length, 0);

  const maisVinteQuatro = ambienteSacola();
  await prepararCiclo(maisVinteQuatro);
  inserirSacola(maisVinteQuatro, {
    criada_em: new Date(agora.getTime() - 26 * 60 * 60_000).toISOString(),
    mudou_em: new Date(agora.getTime() - 25 * 60 * 60_000).toISOString(),
  });
  const graphMais = prepararSacola(maisVinteQuatro).graph;
  await rodarCiclo(maisVinteQuatro.ctx);
  assert.equal(graphMais.marketing.length, 0);
});

test("sacola: conversa aberta envia texto comum por /messages, custo 0 e fora do teto", async () => {
  const amb = ambienteSacola({ TETO_MARKETING_MES: "0" });
  await prepararCiclo(amb);
  inserirSacola(amb);
  const agora = amb.ctx.agora();
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    "5521999998888",
    10,
    new Date(agora.getTime() - 23 * 60 * 60_000).toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 1);
  const envio = graph.mensagens[0];
  assert.equal(
    envio.caminho,
    `/v27.0/${ENV_SACOLA.META_PHONE_NUMBER_ID}/messages`,
  );
  assert.equal(envio.corpo.to, TELEFONE);
  assert.equal(envio.corpo.type, "text");
  assert.equal(
    envio.corpo.text.body,
    "Oi, Maria! Sua peça (Oversized Scorpion P) continua na sacola da NBG Store. 🛒\n\nO cupom *VOLTA5* ainda vale: 5% OFF nela, e soma com 5% OFF no Pix.\n\nVoltar para a sacola: https://www.nbgstore.com.br/comprar/\n\n(Para não receber ofertas, responda SAIR.)",
  );
  const aviso = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.equal(aviso.situacao, "enviado");
  assert.equal(Number(aviso.custo), 0);
  assert.ok(aviso.enviado_em);
});

test("sacola: texto comum de cadastro de 1 peça sai sem cupom e sem nome vira Oi!", async () => {
  const amb = ambienteSacola({ TETO_MARKETING_MES: "0" });
  await prepararCiclo(amb);
  inserirSacola(amb, {
    origem: "cadastro",
    nome: null,
    itens: JSON.stringify([{ nome: "Oversized Scorpion P", quantidade: 1 }]),
    pecas: 1,
  });
  const agora = amb.ctx.agora();
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    "5521999998888",
    10,
    new Date(agora.getTime() - 60 * 60_000).toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.mensagens.length, 1);
  const texto = String(graph.mensagens[0].corpo.text.body);
  assert.ok(texto.startsWith("Oi! Sua peça (1 peça) continua na sacola"));
  assert.ok(!texto.includes("VOLTA5"));
  assert.ok(texto.includes("(Para não receber ofertas, responda SAIR.)"));
});

test("sacola: conversa fechada usa o modelo certo por /marketing_messages", async () => {
  const ambCombo = ambienteSacola();
  await prepararCiclo(ambCombo);
  inserirSacola(ambCombo, {
    itens: JSON.stringify([
      { nome: "Oversized X", quantidade: 1 },
      { nome: "Moletom Y", quantidade: 2 },
    ]),
    pecas: 3,
  });
  const graphCombo = prepararSacola(ambCombo).graph;
  await rodarCiclo(ambCombo.ctx);
  assert.equal(graphCombo.marketing.length, 1);
  assert.equal(
    graphCombo.marketing[0].corpo.template.name,
    "carrinho_abandonado_combo",
  );
  assert.deepEqual(parametrosBody(graphCombo.marketing[0].corpo), [
    "Maria",
    "Oversized X e mais 1",
  ]);

  const ambCadastro = ambienteSacola();
  await prepararCiclo(ambCadastro);
  inserirSacola(ambCadastro, {
    origem: "cadastro",
    itens: JSON.stringify([{ nome: "Oversized X", quantidade: 1 }]),
    pecas: 1,
  });
  const graphCadastro = prepararSacola(ambCadastro).graph;
  await rodarCiclo(ambCadastro.ctx);
  assert.equal(graphCadastro.marketing.length, 1);
  const envio = graphCadastro.marketing[0];
  assert.equal(envio.corpo.template.name, "sacola_sem_cupom");
  assert.deepEqual(parametrosBody(envio.corpo), ["Maria", "1 peça"]);
  const listaBotoes = botoes(envio.corpo);
  assert.equal(
    listaBotoes.find((b: any) => String(b.index) === "0").parameters[0].text,
    "comprar/",
  );
  assert.equal(
    listaBotoes
      .find((b: any) => String(b.index) === "1")
      .parameters.find((p: any) => p.payload !== undefined)?.payload,
    "SAIR",
  );
});

test("sacola: modeloSemCupom vazio descarta o lembrete de cadastro de 1 peça", async () => {
  const amb = ambienteSacola({ MODELO_SEM_CUPOM: "" });
  await prepararCiclo(amb);
  inserirSacola(amb, {
    origem: "cadastro",
    pecas: 1,
  });
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);
  assert.ok(
    amb.banco.um<any>(
      "SELECT lembrete_em FROM sacolas WHERE codigo = ?",
      CODIGO,
    )?.lembrete_em,
  );
});

test("sacola: erro ao listar pedidos não envia e tenta no ciclo seguinte", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  inserirSacola(amb);
  const { graph, nuvemshop } = prepararSacola(amb);
  let falhou = false;
  nuvemshop.falhar = (url: URL) => {
    const sacolaOrders =
      url.pathname.endsWith("/orders") &&
      url.searchParams.has("created_at_min") &&
      !url.searchParams.has("updated_at_min") &&
      !url.searchParams.has("payment_status") &&
      !url.searchParams.has("status") &&
      !url.searchParams.has("q");
    if (!sacolaOrders) return null;
    falhou = true;
    return { status: 500, json: { error: "falha" } };
  };

  await rodarCiclo(amb.ctx);
  assert.ok(falhou);
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 0);
  const aviso = amb.banco.um<any>(
    "SELECT situacao FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.equal(aviso.situacao, "novo");
  assert.equal(
    amb.banco.um<any>("SELECT lembrete_em FROM sacolas WHERE codigo = ?", CODIGO)
      ?.lembrete_em,
    null,
  );

  nuvemshop.falhar = null;
  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
});

test("sacola: limpeza do ciclo apaga sacolas com mudou_em há mais de 7 dias", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  inserirSacola(amb, {
    codigo: "ABCDEFGH2346",
    telefone: null,
    pecas: 0,
    mudou_em: new Date(agora.getTime() - 8 * 24 * 60 * 60_000).toISOString(),
  });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2347",
    telefone: null,
    pecas: 0,
    mudou_em: new Date(agora.getTime() - 1 * 24 * 60 * 60_000).toISOString(),
  });
  prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2346'"),
    null,
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2347'"),
  );
});

test("cupom: limpeza do ciclo apaga o registro do telefone depois de 7 dias", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora().getTime();
  const dia = 24 * 60 * 60_000;
  await definirEstado(amb.banco, "cupom:5521999990001", new Date(agora - 8 * dia).toISOString());
  await definirEstado(amb.banco, "cupom:5521999990002", new Date(agora - dia).toISOString());
  prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM estado WHERE nome = 'cupom:5521999990001'"),
    null,
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM estado WHERE nome = 'cupom:5521999990002'"),
  );
});

test("sacola: falha na parte da sacola não impede os outros avisos do ciclo", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  const pedido = criarPedido({
    id: 9200,
    number: 1200,
    origin: "store",
    channel: "not-provided",
    status: "open",
    payment_status: "paid",
    contact_name: "Maria Silva",
    contact_phone: "21 99999-8888",
    created_at: new Date(agora.getTime() - 60 * 60_000).toISOString(),
    paid_at: new Date(agora.getTime() - 60 * 60_000).toISOString(),
    updated_at: new Date(agora.getTime() - 5 * 60_000).toISOString(),
    fulfillment_orders: [
      criarEnvio({
        id: 701,
        status: "DISPATCHED",
        tracking_info: {
          code: "BR123456789",
          url: "https://rastreio.exemplo/BR123456789",
        },
        fulfilled_at: new Date(agora.getTime() - 5 * 60_000).toISOString(),
        updated_at: new Date(agora.getTime() - 5 * 60_000).toISOString(),
        status_history: [
          {
            to_status: "DISPATCHED",
            happened_at: new Date(agora.getTime() - 5 * 60_000).toISOString(),
          },
        ],
      }),
    ],
  });
  const { graph } = prepararSacola(amb, { pedidos: [pedido] });
  amb.banco.executar("DROP TABLE sacolas");

  await rodarCiclo(amb.ctx);

  assert.ok(
    graph.chamadas.some((c) => c.metodo === "POST" && c.caminho.endsWith("/messages")),
    "o aviso de rastreio deve seguir mesmo com a sacola quebrada",
  );
});

test("sacola: no máximo 10 lembretes por ciclo", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const codigos = "ABCDEFGH2345".split("");
  void codigos;
  for (let i = 0; i < 12; i++) {
    const sufixo = String(i).padStart(2, "0");
    inserirSacola(amb, {
      codigo: `ABCDEFGH23${sufixo.slice(0, 1)}${String.fromCharCode(70 + i)}`.slice(0, 12),
      telefone: `55219999988${String(i).padStart(2, "0")}`,
      nome: `Cliente ${i}`,
    });
  }
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(
    amb.banco.um(
      "SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'sacola'",
    )?.total,
    10,
  );
  assert.ok(graph.marketing.length <= 10);
});

test("sacola: lista SACOLA_TELEFONES restringe quem entra no recurso", async () => {
  const amb = ambienteSacola({
    SACOLA_TELEFONES: "5521999998888",
  });
  await prepararCiclo(amb);
  inserirSacola(amb, { codigo: "ABCDEFGH2346", telefone: "5521999998888" });
  inserirSacola(amb, { codigo: "ABCDEFGH2347", telefone: "5521988887777" });
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.marketing[0].corpo.to, "5521999998888");

  const ambCadastro = ambienteSacola({ SACOLA_TELEFONES: "5521999998888" });
  prepararSacola(ambCadastro, {
    clientes: [
      criarCliente({
        name: "Outro",
        email: "outro@exemplo.com",
        phone: "5521988887777",
      }),
    ],
  });
  await postarSacola(ambCadastro, {
    codigo: "ABCDEFGH2348",
    origem: "cadastro",
    email: "outro@exemplo.com",
    telefone: "21988887777",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(
    ambCadastro.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: recuperados no ciclo e no resumo contam sacola como carrinho", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  const pedido = criarPedido({
    id: 9300,
    number: 1300,
    status: "open",
    payment_status: "paid",
    contact_phone: "21 99999-8888",
    created_at: new Date(agora.getTime() - 30 * 60_000).toISOString(),
    paid_at: new Date(agora.getTime() - 30 * 60_000).toISOString(),
    updated_at: new Date(agora.getTime() - 5 * 60_000).toISOString(),
  });
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
        tentativas, custo, telefone, enviado_em, enviado_por)
     VALUES ('sacola:anterior', 'sacola', 'ABCDEFGH2345', 'ABCDEFGH2345', ?, ?, 'enviado', 0, 0, ?, ?, 'automatico')`,
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    TELEFONE,
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
  );
  prepararSacola(amb, { pedidos: [pedido] });
  await rodarCiclo(amb.ctx);
  const aviso = amb.banco.um<any>(
    "SELECT recuperado FROM avisos WHERE chave = 'sacola:anterior'",
  );
  assert.equal(aviso.recuperado, "9300");
});

test("sacola: resumo semanal conta lembretes de sacola", async () => {
  const amb = ambienteSacola();
  amb.definirAgora("2026-12-21T12:00:00Z"); // segunda-feira 9h em Brasília
  const agora = amb.ctx.agora();
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
        tentativas, custo, telefone, enviado_em, enviado_por)
     VALUES ('sacola:x', 'sacola', 'x', 'x', ?, ?, 'enviado', 0, 0, ?, ?, 'automatico')`,
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
    TELEFONE,
    new Date(agora.getTime() - 2 * 60 * 60_000).toISOString(),
  );
  const telegram = servirTelegram(amb.rede);
  const { mandarResumo } = await import("../src/resumo.ts");
  await mandarResumo(amb.ctx);
  const texto = String(telegram.enviados.at(-1)?.text ?? "");
  assert.ok(texto.includes("Lembretes enviados na semana: 1"));
});

// Correções da tarefa anterior

test("sacola: texto comum de 2 peças ou mais usa Suas peças", async () => {
  const amb = ambienteSacola({ TETO_MARKETING_MES: "0" });
  await prepararCiclo(amb);
  inserirSacola(amb, {
    itens: JSON.stringify([
      { nome: "Oversized X", quantidade: 1 },
      { nome: "Moletom Y", quantidade: 2 },
    ]),
    pecas: 3,
  });
  const agora = amb.ctx.agora();
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    TELEFONE,
    10,
    new Date(agora.getTime() - 60 * 60_000).toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.mensagens.length, 1);
  const texto = String(graph.mensagens[0].corpo.text.body);
  assert.ok(
    texto.startsWith(
      "Oi, Maria! Suas peças (Oversized X e mais 1) continuam na sacola da NBG Store. 🛒",
    ),
  );
  assert.ok(!texto.includes("Sua peça ("));
});

test("sacola: com ENTREGA=teste lembrete e cupom só saem para TESTE_TELEFONES", async () => {
  const amb = ambienteSacola({
    ENTREGA: "teste",
    TESTE_TELEFONES: TELEFONE,
  });
  await prepararCiclo(amb);
  inserirSacola(amb, { codigo: CODIGO, telefone: TELEFONE });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2346",
    telefone: "5521988887777",
    nome: "Outro",
  });
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 1);
  assert.equal(graph.marketing[0].corpo.to, TELEFONE);
  assert.equal(
    amb.banco.um<any>(
      "SELECT lembrete_em FROM sacolas WHERE codigo = 'ABCDEFGH2346'",
    )?.lembrete_em !== null,
    true,
  );

  const permitido = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.cupom.teste.1",
    "Quero meu cupom da NBG Store",
  );
  assert.equal(permitido.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.to, TELEFONE);

  const bloqueado = await enviarWhats(
    amb,
    "5521988887777",
    "Outro",
    "wamid.cupom.teste.2",
    "Quero meu cupom da NBG Store",
  );
  assert.equal(bloqueado.status, 200);
  assert.equal(graph.mensagens.length, 1);
});

test("sacola: cadastro com itens vazios em código existente zera peças sem consultar Nuvemshop", async () => {
  const amb = ambienteSacola();
  prepararSacola(amb);
  inserirSacola(amb, {
    origem: "cadastro",
    telefone: TELEFONE,
    nome: "Maria",
    itens: JSON.stringify([{ nome: "Peça A", quantidade: 2 }]),
    pecas: 2,
  });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "outro@exemplo.com",
    telefone: "21988887777",
    itens: [],
  });
  assert.equal(resposta.status, 204);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.pecas, 0);
  assert.deepEqual(JSON.parse(sacola.itens), []);
  assert.equal(sacola.telefone, TELEFONE);
  assert.equal(sacola.nome, "Maria");
  assert.equal(amb.rede.chamadasEm("api.nuvemshop.com.br").length, 0);
});

// Resposta com o cupom

const TEXTO_CUPOM =
  "Aqui está seu cupom: *VOLTA5* 🎮\n\n5% OFF em 1 peça (1 uso por cliente, desconto de até R$ 6,25), e soma com 5% OFF no Pix.\n\nVoltar para a sacola: https://www.nbgstore.com.br/comprar/\n\nQualquer dúvida sobre tamanho ou frete, é só responder por aqui. (Para não receber ofertas, responda SAIR.)";
const AVISO_CUPOM = "Cupom VOLTA5 enviado automaticamente.";
const MENSAGEM_CUPOM = `Oi! Quero meu cupom da NBG Store. Sacola: ${CODIGO}`;

function payloadWhats(
  waId: string,
  nome: string,
  id: string,
  texto: string,
  timestamp: string,
) {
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
                phone_number_id: ENV_SACOLA.META_PHONE_NUMBER_ID,
              },
              contacts: [{ profile: { name: nome }, wa_id: waId }],
              messages: [
                {
                  from: waId,
                  id,
                  timestamp,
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

async function enviarWhats(
  amb: Ambiente,
  waId: string,
  nome: string,
  id: string,
  texto: string,
): Promise<Response> {
  const timestamp = String(Math.floor(amb.ctx.agora().getTime() / 1000));
  return tratar(
    requisicaoMeta(
      payloadWhats(waId, nome, id, texto, timestamp),
      ENV_SACOLA.META_APP_SECRET,
    ),
    amb.ctx,
  );
}

test("cupom: liga a sacola da janelinha ao número e responde uma vez por 24 h", async () => {
  const amb = ambienteSacola();
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  const { graph, telegram } = prepararSacola(amb);

  const primeira = await enviarWhats(
    amb,
    TELEFONE,
    "  Maria   Silva ",
    "wamid.cupom.1",
    "Oi!  quero MEU cupom da nbg store.\nSacola: ABCDEFGH2345",
  );
  assert.equal(primeira.status, 200);
  assert.equal(graph.mensagens.length, 1);
  const envio = graph.mensagens[0].corpo;
  assert.equal(
    graph.mensagens[0].caminho,
    `/v27.0/${ENV_SACOLA.META_PHONE_NUMBER_ID}/messages`,
  );
  assert.equal(envio.to, TELEFONE);
  assert.equal(envio.type, "text");
  assert.equal(envio.text.body, TEXTO_CUPOM);

  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.telefone, TELEFONE);
  assert.equal(sacola.nome, "Maria");
  assert.ok(sacola.ligada_em);
  assert.ok(sacola.cupom_em);
  assert.ok(
    telegram.enviados.some(
      (item) => String(item?.text ?? "") === AVISO_CUPOM,
    ),
  );

  const repetida = await enviarWhats(
    amb,
    TELEFONE,
    "Maria Silva",
    "wamid.cupom.2",
    MENSAGEM_CUPOM,
  );
  assert.equal(repetida.status, 200);
  const reenvio = await enviarWhats(
    amb,
    TELEFONE,
    "Maria Silva",
    "wamid.cupom.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(reenvio.status, 200);
  assert.equal(graph.mensagens.length, 1);

  amb.avancar(25 * 60 * 60_000);
  const depois = await enviarWhats(
    amb,
    TELEFONE,
    "Maria Silva",
    "wamid.cupom.3",
    MENSAGEM_CUPOM,
  );
  assert.equal(depois.status, 200);
  assert.equal(graph.mensagens.length, 2);
});

test("cupom: número fora de SACOLA_TELEFONES só tem o atendimento normal", async () => {
  const amb = ambienteSacola({ SACOLA_TELEFONES: "5521988887777" });
  inserirSacola(amb, { telefone: null, nome: null });
  const { graph, telegram } = prepararSacola(amb);
  const resposta = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.fora.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  const sacola = amb.banco.um<any>(
    "SELECT telefone FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.telefone, null);
  assert.ok(
    telegram.enviados.some((item) => String(item?.text ?? "") === MENSAGEM_CUPOM),
  );
  assert.ok(
    amb.banco.um<any>(
      "SELECT 1 AS x FROM recebidas WHERE wamid = 'wamid.fora.1'",
    ),
  );
});

test("cupom: código ausente, vencido, desconhecido ou já usado não liga a sacola e responde", async () => {
  const amb = ambienteSacola();
  const agora = amb.ctx.agora();
  const VENCIDA = "ABCDEFGH2346";
  const CADASTRO = "ABCDEFGH2347";
  const OUTRO = "ABCDEFGH2348";
  inserirSacola(amb, {
    codigo: VENCIDA,
    telefone: null,
    criada_em: new Date(agora.getTime() - 25 * 60 * 60_000).toISOString(),
  });
  inserirSacola(amb, {
    codigo: CADASTRO,
    origem: "cadastro",
    telefone: null,
    itens: JSON.stringify([{ nome: "Peça A", quantidade: 1 }]),
  });
  inserirSacola(amb, {
    codigo: OUTRO,
    telefone: "5521988887777",
    nome: "Outro",
  });
  const { graph } = prepararSacola(amb);

  const semCodigo = await enviarWhats(
    amb,
    "5521900000001",
    "Ana",
    "wamid.sem.1",
    "Quero meu cupom da NBG Store",
  );
  assert.equal(semCodigo.status, 200);

  const vencido = await enviarWhats(
    amb,
    "5521900000002",
    "Ana",
    "wamid.vem.1",
    `Quero meu cupom da NBG Store. Sacola: ${VENCIDA}`,
  );
  assert.equal(vencido.status, 200);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", VENCIDA)
      ?.telefone,
    null,
  );

  const desconhecido = await enviarWhats(
    amb,
    "5521900000003",
    "Ana",
    "wamid.des.1",
    "Quero meu cupom da NBG Store. Sacola: ABCDEFGH9999",
  );
  assert.equal(desconhecido.status, 200);

  const cadastro = await enviarWhats(
    amb,
    "5521900000004",
    "Ana",
    "wamid.cad.1",
    `Quero meu cupom da NBG Store. Sacola: ${CADASTRO}`,
  );
  assert.equal(cadastro.status, 200);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", CADASTRO)
      ?.telefone,
    null,
  );

  const outro = await enviarWhats(
    amb,
    "5521900000005",
    "Ana",
    "wamid.out.1",
    `Quero meu cupom da NBG Store. Sacola: ${OUTRO}`,
  );
  assert.equal(outro.status, 200);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", OUTRO)
      ?.telefone,
    "5521988887777",
  );
  assert.equal(graph.mensagens.length, 5);
});

test("cupom: reserva gravada antes do envio e liberada quando a Meta recusa", async () => {
  const amb = ambienteSacola();
  inserirSacola(amb, { telefone: null, nome: null });
  const envios: any[] = [];
  let reservaAntes = false;
  let recusar = true;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init, corpo) => {
      if (
        (init.method ?? "").toUpperCase() === "POST" &&
        url.pathname.endsWith("/messages")
      ) {
        envios.push(corpo);
        if (envios.length === 1) {
          const linha = amb.banco.um<any>(
            "SELECT valor FROM estado WHERE nome = ?",
            `cupom:${TELEFONE}`,
          );
          reservaAntes = Boolean(linha?.valor);
        }
        if (recusar) {
          return { status: 400, json: { error: { code: 100, title: "recusado" } } };
        }
        return {
          json: {
            messages: [{ id: "wamid.cupom-ok" }],
            contacts: [{ wa_id: corpo?.to }],
          },
        };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  const telegram = servirTelegram(amb.rede);

  const recusa = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.rec.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(recusa.status, 200);
  assert.ok(reservaAntes);
  assert.equal(envios.length, 1);
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM estado WHERE nome = ?", `cupom:${TELEFONE}`),
    null,
  );
  assert.ok(
    !telegram.enviados.some(
      (item) => String(item?.text ?? "") === AVISO_CUPOM,
    ),
  );

  recusar = false;
  const sucesso = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.rec.2",
    MENSAGEM_CUPOM,
  );
  assert.equal(sucesso.status, 200);
  assert.equal(envios.length, 2);
  assert.ok(
    telegram.enviados.some(
      (item) => String(item?.text ?? "") === AVISO_CUPOM,
    ),
  );
  assert.ok(
    amb.banco.um<any>("SELECT valor FROM estado WHERE nome = ?", `cupom:${TELEFONE}`),
  );
});

test("cupom: fluxo inteiro — sacola enviada, cupom respondido e um lembrete 2 h depois com custo 0", async () => {
  const amb = ambienteSacola({ TETO_MARKETING_MES: "0" });
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  assert.equal(resposta.status, 204);
  const { graph } = prepararSacola(amb);

  const cupom = await enviarWhats(
    amb,
    TELEFONE,
    "Maria Silva",
    "wamid.fluxo.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(cupom.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.text.body, TEXTO_CUPOM);
  assert.equal(await gastoMarketingMes(amb.ctx, amb.ctx.agora()), 0);

  await prepararCiclo(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.marketing.length, 0);

  amb.avancar(2 * 60 * 60_000 + 5 * 60_000);
  await prepararCiclo(amb);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 2);
  const lembrete = graph.mensagens[1].corpo;
  assert.equal(lembrete.to, TELEFONE);
  assert.equal(lembrete.type, "text");
  assert.ok(
    String(lembrete.text.body).startsWith(
      "Oi, Maria! Sua peça (Oversized Scorpion P) continua na sacola da NBG Store. 🛒",
    ),
  );
  const aviso = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.equal(aviso.situacao, "enviado");
  assert.equal(Number(aviso.custo), 0);
  assert.equal(await gastoMarketingMes(amb.ctx, amb.ctx.agora()), 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.mensagens.length, 2);
});

test("cupom: quem pediu SAIR recebe o cupom e continua sem lembrete", async () => {
  const amb = ambienteSacola();
  const agora = amb.ctx.agora();
  amb.banco.executar(
    "INSERT INTO preferencias (telefone, saiu_em) VALUES (?, ?)",
    TELEFONE,
    new Date(agora.getTime() - 5 * 24 * 60 * 60_000).toISOString(),
  );
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  const { graph } = prepararSacola(amb);

  const cupom = await enviarWhats(
    amb,
    TELEFONE,
    "Maria Silva",
    "wamid.saiu.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(cupom.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.text.body, TEXTO_CUPOM);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", CODIGO)
      ?.telefone,
    TELEFONE,
  );

  amb.avancar(2 * 60 * 60_000 + 5 * 60_000);
  await prepararCiclo(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 1);
});

test("cupom: falha no aviso do Telegram ou na resposta não perde a mensagem nem reenvia em laço", async () => {
  const ambTelegram = ambienteSacola();
  inserirSacola(ambTelegram, { telefone: null, nome: null });
  const graphTelegram = servirGraph(ambTelegram);
  const telegram = servirTelegram(ambTelegram.rede, {
    responderMetodo: (metodo, corpo) => {
      if (
        metodo === "sendMessage" &&
        String(corpo?.text ?? "").includes("Cupom VOLTA5")
      ) {
        return { status: 500, json: { ok: false } };
      }
      return null;
    },
  });
  const respostaAviso = await enviarWhats(
    ambTelegram,
    TELEFONE,
    "Maria",
    "wamid.aviso.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(respostaAviso.status, 200);
  assert.equal(graphTelegram.mensagens.length, 1);
  assert.ok(
    telegram.enviados.some(
      (item) => String(item?.text ?? "") === MENSAGEM_CUPOM,
    ),
  );
  assert.ok(
    ambTelegram.banco.um<any>(
      "SELECT 1 AS x FROM recebidas WHERE wamid = 'wamid.aviso.1'",
    ),
  );
  assert.ok(
    !telegram.enviados.some(
      (item) => String(item?.text ?? "") === AVISO_CUPOM,
    ),
  );

  const ambResposta = ambienteSacola();
  inserirSacola(ambResposta, { telefone: null, nome: null });
  const envios: any[] = [];
  ambResposta.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init, corpo) => {
      if (
        (init.method ?? "").toUpperCase() === "POST" &&
        url.pathname.endsWith("/messages")
      ) {
        envios.push(corpo);
        return { status: 500, json: { error: { code: 500, title: "erro" } } };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  const telegramResposta = servirTelegram(ambResposta.rede);
  const respostaErro = await enviarWhats(
    ambResposta,
    TELEFONE,
    "Maria",
    "wamid.erro.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(respostaErro.status, 200);
  assert.equal(envios.length, 1);
  assert.ok(
    telegramResposta.enviados.some(
      (item) => String(item?.text ?? "") === MENSAGEM_CUPOM,
    ),
  );
  assert.ok(
    ambResposta.banco.um<any>(
      "SELECT 1 AS x FROM recebidas WHERE wamid = 'wamid.erro.1'",
    ),
  );
  const reenvio = await enviarWhats(
    ambResposta,
    TELEFONE,
    "Maria",
    "wamid.erro.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(reenvio.status, 200);
  assert.equal(envios.length, 1);
  const outro = await enviarWhats(
    ambResposta,
    TELEFONE,
    "Maria",
    "wamid.erro.2",
    MENSAGEM_CUPOM,
  );
  assert.equal(outro.status, 200);
  assert.equal(envios.length, 1);
});

test("cupom: mensagem que é SAIR nunca é tratada como pedido de cupom", async () => {
  const amb = ambienteSacola();
  inserirSacola(amb, { telefone: null, nome: null });
  const { graph } = prepararSacola(amb);
  const resposta = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.sair.1",
    "  sair. ",
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.text.body, TEXTO_SAIDA);
  const sacola = amb.banco.um<any>(
    "SELECT telefone FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.telefone, null);
  assert.ok(
    amb.banco.um<any>(
      "SELECT saiu_em FROM preferencias WHERE telefone = ?",
      TELEFONE,
    )?.saiu_em,
  );
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM estado WHERE nome = ?", `cupom:${TELEFONE}`),
    null,
  );
});

// Correções da revisão

test("cupom: contato sem telefone com from_user_id de 11 dígitos não responde nem liga a sacola", async () => {
  const amb = ambienteSacola();
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Oversized Scorpion P", quantidade: 1 }],
  });
  const { graph } = prepararSacola(amb);
  const idUsuario = "21999998888";
  const timestamp = String(Math.floor(amb.ctx.agora().getTime() / 1000));
  const payload = {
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
                phone_number_id: ENV_SACOLA.META_PHONE_NUMBER_ID,
              },
              contacts: [{ profile: { name: "Maria" }, user_id: idUsuario }],
              messages: [
                {
                  from_user_id: idUsuario,
                  id: "wamid.sem.telefone.1",
                  timestamp,
                  type: "text",
                  text: { body: MENSAGEM_CUPOM },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const resposta = await tratar(
    requisicaoMeta(payload, ENV_SACOLA.META_APP_SECRET),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", CODIGO)
      ?.telefone,
    null,
  );
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM estado WHERE nome = ?", `cupom:${TELEFONE}`),
    null,
  );
});

test("sacola: limitador geral por origem responde 429 ao criar/consultar e 503 sem binding", async () => {
  const chaves: string[] = [];
  let permitir = false;
  const amb = ambienteSacola(
    {},
    {
      limitarGeral: async (chave: string) => {
        chaves.push(chave);
        return { success: permitir };
      },
    },
  );
  prepararSacola(amb, {
    clientes: [
      criarCliente({ email: "maria@exemplo.com", phone: "5521999998888" }),
    ],
  });

  const janelinha = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(janelinha.status, 429);
  const cadastro = await postarSacola(amb, {
    codigo: "ABCDEFGH2346",
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(cadastro.status, 429);
  assert.deepEqual(chaves, ["janelinha", "cadastro"]);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
  assert.equal(amb.rede.chamadasEm("api.nuvemshop.com.br").length, 0);

  permitir = true;
  const criada = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(criada.status, 204);
  const depoisDeCriar = chaves.length;
  const atualizada = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 2 }],
  });
  assert.equal(atualizada.status, 204);
  assert.equal(chaves.length, depoisDeCriar);

  const semBinding = criarAmbiente({
    env: { ...ENV_SACOLA },
    limitar: async () => ({ success: true }),
  });
  const respostaSem = await postarSacola(semBinding, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(respostaSem.status, 503);
  assert.equal(
    semBinding.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
});

test("sacola: cadastro com código gravado e telefone equivalente atualiza sem consultar a Nuvemshop", async () => {
  const amb = ambienteSacola();
  prepararSacola(amb);
  inserirSacola(amb, {
    origem: "cadastro",
    telefone: TELEFONE,
    nome: "Maria",
    itens: JSON.stringify([{ nome: "Peça A", quantidade: 1 }]),
    pecas: 1,
  });
  const antes = amb.banco.um<any>(
    "SELECT criada_em, mudou_em FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  const resposta = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça B", quantidade: 2 }],
  });
  assert.equal(resposta.status, 204);
  assert.equal(amb.rede.chamadasEm("api.nuvemshop.com.br").length, 0);
  const sacola = amb.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(sacola.pecas, 2);
  assert.deepEqual(JSON.parse(sacola.itens), [
    { nome: "Peça B", quantidade: 2 },
  ]);
  assert.equal(sacola.telefone, TELEFONE);
  assert.equal(sacola.nome, "Maria");
  assert.equal(sacola.criada_em, antes.criada_em);
  assert.notEqual(sacola.mudou_em, antes.mudou_em);
});

test("sacola: no máximo 10 lembretes pagos por dia de Brasília e texto grátis não conta", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  const enviadoEm = new Date(agora.getTime() - 60 * 60_000).toISOString();
  for (let indice = 0; indice < 10; indice++) {
    amb.banco.executar(
      `INSERT INTO avisos
         (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao,
          tentativas, custo, telefone, enviado_em, enviado_por)
       VALUES (?, 'sacola', ?, ?, ?, ?, 'enviado', 0, 0.3217, ?, ?, 'automatico')`,
      `sacola:pago-${indice}`,
      `pago-${indice}`,
      `pago-${indice}`,
      enviadoEm,
      enviadoEm,
      `55219000000${String(indice).padStart(2, "0")}`,
      enviadoEm,
    );
  }
  inserirSacola(amb, { codigo: CODIGO, telefone: TELEFONE });
  const outroCodigo = "ABCDEFGH2346";
  const outroTelefone = "5521988887777";
  inserirSacola(amb, {
    codigo: outroCodigo,
    telefone: outroTelefone,
    nome: "Ana",
  });
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    outroTelefone,
    10,
    new Date(agora.getTime() - 60 * 60_000).toISOString(),
  );
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);

  assert.equal(graph.marketing.length, 0);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.to, outroTelefone);
  assert.ok(
    amb.banco.um<any>("SELECT lembrete_em FROM sacolas WHERE codigo = ?", CODIGO)
      ?.lembrete_em,
  );
  const descartado = amb.banco.um<any>(
    "SELECT situacao FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.equal(descartado.situacao, "descartado");
});

function chamadasSacolaOrders(amb: Ambiente): Chamada[] {
  return amb.rede.chamadasEm("api.nuvemshop.com.br").filter((chamada) => {
    const url = new URL(chamada.url);
    return (
      url.pathname.endsWith("/orders") &&
      url.searchParams.has("created_at_min") &&
      !url.searchParams.has("updated_at_min") &&
      !url.searchParams.has("payment_status") &&
      !url.searchParams.has("status") &&
      !url.searchParams.has("q")
    );
  });
}

test("sacola: uma leitura de pedidos por ciclo dos últimos 2 dias e falha bloqueia todas", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  inserirSacola(amb, { codigo: CODIGO, telefone: TELEFONE });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2346",
    telefone: "5521988887777",
    nome: "Ana",
  });
  const { graph } = prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  const chamadas = chamadasSacolaOrders(amb);
  assert.equal(chamadas.length, 1);
  assert.equal(
    new URL(chamadas[0].url).searchParams.get("created_at_min"),
    new Date(agora.getTime() - 2 * 24 * 60 * 60_000).toISOString(),
  );
  assert.equal(graph.marketing.length, 2);

  const falha = ambienteSacola();
  await prepararCiclo(falha);
  inserirSacola(falha, { codigo: CODIGO, telefone: TELEFONE });
  inserirSacola(falha, {
    codigo: "ABCDEFGH2346",
    telefone: "5521988887777",
    nome: "Ana",
  });
  const preparado = prepararSacola(falha);
  preparado.nuvemshop.falhar = (url: URL) => {
    const chamada = chamadasSacolaOrders(falha).find(
      (item) => item.url === url.toString(),
    );
    if (!chamada) return null;
    return { status: 500, json: { error: "falha" } };
  };
  await rodarCiclo(falha.ctx);
  assert.equal(chamadasSacolaOrders(falha).length, 1);
  assert.equal(preparado.graph.marketing.length, 0);
  assert.equal(
    falha.banco.um("SELECT COUNT(*) AS total FROM avisos WHERE tipo = 'sacola' AND situacao = 'novo'")
      ?.total,
    2,
  );
});

test("sacola: criada_em renovada de 0 para 1 peça libera ligação por 24 h e compra antiga não bloqueia", async () => {
  const amb = ambienteSacola();
  const agora = amb.ctx.agora();
  const velha = new Date(agora.getTime() - 3 * 24 * 60 * 60_000).toISOString();
  inserirSacola(amb, {
    origem: "janelinha",
    telefone: null,
    nome: null,
    pecas: 0,
    itens: "[]",
    criada_em: velha,
    mudou_em: velha,
  });
  const { graph } = prepararSacola(amb);
  await postarSacola(amb, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  const renovada = amb.banco.um<any>(
    "SELECT criada_em FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(renovada.criada_em, agora.toISOString());

  const resposta = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.renovada.1",
    MENSAGEM_CUPOM,
  );
  assert.equal(resposta.status, 200);
  assert.equal(
    amb.banco.um<any>("SELECT telefone FROM sacolas WHERE codigo = ?", CODIGO)
      ?.telefone,
    TELEFONE,
  );
  assert.equal(graph.mensagens.length, 1);

  const compra = ambienteSacola();
  const agoraCompra = compra.ctx.agora();
  const velhaCompra = new Date(
    agoraCompra.getTime() - 3 * 24 * 60 * 60_000,
  ).toISOString();
  inserirSacola(compra, {
    origem: "janelinha",
    telefone: TELEFONE,
    nome: "Maria",
    pecas: 0,
    itens: "[]",
    criada_em: velhaCompra,
    mudou_em: velhaCompra,
  });
  await postarSacola(compra, {
    codigo: CODIGO,
    origem: "janelinha",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  const pedidoAntigo = criarPedido({
    id: 9400,
    number: 1400,
    status: "open",
    payment_status: "paid",
    contact_phone: "21 99999-8888",
    created_at: new Date(agoraCompra.getTime() - 4 * 60 * 60_000).toISOString(),
    paid_at: new Date(agoraCompra.getTime() - 4 * 60 * 60_000).toISOString(),
    updated_at: new Date(agoraCompra.getTime() - 4 * 60 * 60_000).toISOString(),
  });
  compra.avancar(2 * 60 * 60_000 + 5 * 60_000);
  await prepararCiclo(compra);
  const preparado = prepararSacola(compra, { pedidos: [pedidoAntigo] });
  await rodarCiclo(compra.ctx);
  assert.equal(preparado.graph.marketing.length, 1);
});

function servirClientesRetidos(amb: Ambiente) {
  let liberar: () => void = () => {};
  const portao = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  let primeira = true;
  let chegou = false;
  amb.rede.quando(
    (url) => url.hostname === "api.nuvemshop.com.br",
    async (url) => {
      if (!url.pathname.endsWith("/customers")) {
        return { status: 404, texto: "Rota não encontrada" };
      }
      if (primeira) {
        primeira = false;
        chegou = true;
        await portao;
      }
      return {
        json: [
          criarCliente({
            name: "Maria Silva",
            email: "maria@exemplo.com",
            phone: "5521999998888",
          }),
        ],
      };
    },
  );
  return {
    liberar: () => liberar(),
    chegou: () => chegou,
  };
}

test("sacola: corrida de pedidos do mesmo código vence pela hora de chegada (esvaziar e 1 para 2 peças)", async () => {
  const esvaziar = ambienteSacola();
  const controlEsvaziar = servirClientesRetidos(esvaziar);
  const primeiroEsvaziar = postarSacola(esvaziar, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça A", quantidade: 1 }],
  });
  while (!controlEsvaziar.chegou()) {
    await new Promise((resolver) => setTimeout(resolver, 1));
  }
  esvaziar.avancar(1000);
  const segundoEsvaziar = await postarSacola(esvaziar, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [],
  });
  assert.equal(segundoEsvaziar.status, 204);
  controlEsvaziar.liberar();
  assert.equal((await primeiroEsvaziar).status, 204);
  const zerada = esvaziar.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(zerada.pecas, 0);
  assert.deepEqual(JSON.parse(zerada.itens), []);
  assert.equal(zerada.telefone, null);
  assert.equal(zerada.nome, null);

  const duasPecas = ambienteSacola();
  const controlDuas = servirClientesRetidos(duasPecas);
  const primeiroDuas = postarSacola(duasPecas, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça A", quantidade: 1 }],
  });
  while (!controlDuas.chegou()) {
    await new Promise((resolver) => setTimeout(resolver, 1));
  }
  duasPecas.avancar(1000);
  const segundoDuas = await postarSacola(duasPecas, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça A", quantidade: 2 }],
  });
  assert.equal(segundoDuas.status, 204);
  controlDuas.liberar();
  assert.equal((await primeiroDuas).status, 204);
  const ficouDuas = duasPecas.banco.um<any>(
    "SELECT * FROM sacolas WHERE codigo = ?",
    CODIGO,
  );
  assert.equal(ficouDuas.pecas, 2);
  assert.deepEqual(JSON.parse(ficouDuas.itens), [
    { nome: "Peça A", quantidade: 2 },
  ]);
});

test("sacola: pedido atrasado que perdeu a corrida não apaga a outra sacola da pessoa", async () => {
  const amb = ambienteSacola();
  inserirSacola(amb, { codigo: "ABCDEFGH2346", origem: "cadastro", pecas: 2 });
  const control = servirClientesRetidos(amb);
  const corpo = {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
  };
  const primeiro = postarSacola(amb, {
    ...corpo,
    itens: [{ nome: "Peça A", quantidade: 1 }],
  });
  while (!control.chegou()) {
    await new Promise((resolver) => setTimeout(resolver, 1));
  }
  amb.avancar(1000);
  await postarSacola(amb, { ...corpo, itens: [] });
  control.liberar();
  await primeiro;
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2346'"),
  );
});

test("sacola: cadastro vazio sem telefone ou fora da lista não grava nada", async () => {
  const amb = ambienteSacola({ SACOLA_TELEFONES: "5521900000000" });
  prepararSacola(amb);
  const corpo = { codigo: CODIGO, origem: "cadastro", itens: [] };
  await postarSacola(amb, corpo);
  await postarSacola(amb, {
    ...corpo,
    email: "maria@exemplo.com",
    telefone: "21999998888",
  });
  assert.equal(amb.banco.um("SELECT 1 AS x FROM sacolas"), null);
});

test("sacola: telefonePermitido vale antes de gravar no cadastro e ao ligar pelo código", async () => {
  const amb = ambienteSacola({
    ENTREGA: "teste",
    TESTE_TELEFONES: "5521900000000",
  });
  const { graph } = prepararSacola(amb, {
    clientes: [
      criarCliente({
        name: "Maria Silva",
        email: "maria@exemplo.com",
        phone: "5521999998888",
      }),
    ],
  });
  const cadastro = await postarSacola(amb, {
    codigo: CODIGO,
    origem: "cadastro",
    email: "maria@exemplo.com",
    telefone: "21999998888",
    itens: [{ nome: "Peça", quantidade: 1 }],
  });
  assert.equal(cadastro.status, 204);
  assert.equal(
    amb.banco.um("SELECT COUNT(*) AS total FROM sacolas")?.total,
    0,
  );
  assert.equal(amb.rede.chamadasEm("api.nuvemshop.com.br").length, 0);

  const codigoLivre = "ABCDEFGH2346";
  inserirSacola(amb, {
    codigo: codigoLivre,
    origem: "janelinha",
    telefone: null,
    nome: null,
  });
  const cupom = await enviarWhats(
    amb,
    TELEFONE,
    "Maria",
    "wamid.bloqueado.1",
    `Quero meu cupom da NBG Store. Sacola: ${codigoLivre}`,
  );
  assert.equal(cupom.status, 200);
  assert.equal(
    amb.banco.um<any>(
      "SELECT telefone FROM sacolas WHERE codigo = ?",
      codigoLivre,
    )?.telefone,
    null,
  );
  assert.equal(graph.mensagens.length, 0);
});

test("sacola: janelinha sem telefone apaga em 2 dias, as demais em 7, e há índice em telefone", async () => {
  const amb = ambienteSacola();
  await prepararCiclo(amb);
  const agora = amb.ctx.agora();
  const tresDias = new Date(agora.getTime() - 3 * 24 * 60 * 60_000).toISOString();
  inserirSacola(amb, {
    codigo: "ABCDEFGH2345",
    origem: "janelinha",
    telefone: null,
    pecas: 0,
    mudou_em: tresDias,
  });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2346",
    origem: "janelinha",
    telefone: TELEFONE,
    pecas: 0,
    mudou_em: tresDias,
  });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2347",
    origem: "cadastro",
    telefone: null,
    pecas: 0,
    mudou_em: tresDias,
  });
  inserirSacola(amb, {
    codigo: "ABCDEFGH2348",
    origem: "janelinha",
    telefone: null,
    pecas: 0,
    mudou_em: new Date(agora.getTime() - 24 * 60 * 60_000).toISOString(),
  });
  prepararSacola(amb);
  await rodarCiclo(amb.ctx);
  assert.equal(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2345'"),
    null,
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2346'"),
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2347'"),
  );
  assert.ok(
    amb.banco.um("SELECT 1 AS x FROM sacolas WHERE codigo = 'ABCDEFGH2348'"),
  );
  const indices = amb.banco.todos<any>("PRAGMA index_list(sacolas)");
  assert.ok(indices.some((item) => item.name === "idx_sacolas_telefone"));
});

test("sacola: texto comum manda callback da chave e não sobrescreve situação já alterada", async () => {
  const amb = ambienteSacola({ TETO_MARKETING_MES: "0" });
  await prepararCiclo(amb);
  inserirSacola(amb);
  const agora = amb.ctx.agora();
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    TELEFONE,
    10,
    new Date(agora.getTime() - 60 * 60_000).toISOString(),
  );
  servirNuvemshopMarketing(amb.rede, { pedidos: [], checkouts: [] });
  servirTelegram(amb.rede);
  let corpoEnviado: any = null;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (_url, _init, corpo) => {
      corpoEnviado = corpo;
      amb.banco.executar(
        "UPDATE avisos SET situacao = 'falhou', motivo = 'status antes' WHERE chave = ?",
        `sacola:${CODIGO}`,
      );
      return {
        json: {
          messages: [{ id: "wamid.texto-tardio" }],
          contacts: [{ wa_id: corpo?.to }],
        },
      };
    },
  );
  await rodarCiclo(amb.ctx);
  assert.ok(corpoEnviado);
  assert.equal(corpoEnviado.biz_opaque_callback_data, `sacola:${CODIGO}`);
  const aviso = amb.banco.um<any>(
    "SELECT * FROM avisos WHERE chave = ?",
    `sacola:${CODIGO}`,
  );
  assert.equal(aviso.situacao, "falhou");
  assert.equal(aviso.wamid, "wamid.texto-tardio");
  assert.ok(aviso.enviado_em);
});
