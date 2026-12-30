import test from "node:test";
import assert from "node:assert/strict";
import { tratar } from "../src/index.ts";
import {
  criarAmbiente,
  definirEstado,
  requisicaoMeta,
  requisicaoTelegram,
  servirTelegram,
} from "./apoio.ts";

const ENV_ATENDIMENTO = {
  TELEGRAM_ATENDENTES: "42",
  ENTREGA: "meta",
  META_TOKEN: "token-meta-teste",
  META_APP_SECRET: "segredo-app-teste",
  META_VERIFY_TOKEN: "verify-teste",
  META_PHONE_NUMBER_ID: "123456789",
};

function conversa(
  amb: ReturnType<typeof criarAmbiente>,
  waId: string,
  topicoId: number,
  ultimaRecebida = "2026-12-20T11:30:00.000Z",
) {
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    waId,
    topicoId,
    ultimaRecebida,
  );
}

function servirGraph(
  amb: ReturnType<typeof criarAmbiente>,
  responder?: (url: URL, init: RequestInit, corpo: any) => any | Promise<any>,
) {
  const estado = {
    mensagens: [] as any[],
    midias: [] as any[],
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    async (url, init, corpo) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      if (metodo === "POST" && /\/media$/.test(url.pathname)) {
        estado.midias.push({
          url: url.toString(),
          corpo,
          formulario: undefined as any,
        });
        if (responder) {
          const resposta = await responder(url, init, corpo);
          if (resposta !== undefined && resposta !== null) return resposta;
        }
        return { json: { id: `media-${++estado.sequencia}` } };
      }
      if (metodo === "POST" && /\/messages$/.test(url.pathname)) {
        estado.mensagens.push({
          url: url.toString(),
          corpo,
          cabecalhos: init.headers,
        });
        if (responder) {
          const resposta = await responder(url, init, corpo);
          if (resposta !== undefined && resposta !== null) return resposta;
        }
        return {
          json: {
            messages: [{ id: `wamid.resp-${++estado.sequencia}` }],
            contacts: [{ wa_id: corpo?.to ?? "" }],
          },
        };
      }
      if (responder) {
        const resposta = await responder(url, init, corpo);
        if (resposta !== undefined && resposta !== null) return resposta;
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  return estado;
}

function updateTexto(
  dados: {
    texto?: string;
    thread?: number;
    chatId?: number;
    autorId?: number;
    updateId?: number;
    messageId?: number;
    isBot?: boolean;
  } = {},
) {
  return {
    update_id: dados.updateId ?? 100,
    message: {
      message_id: dados.messageId ?? 601,
      message_thread_id: dados.thread ?? 950,
      chat: { id: dados.chatId ?? -1001234567890, type: "supergroup" },
      from: {
        id: dados.autorId ?? 42,
        first_name: "Lucas",
        is_bot: dados.isBot ?? false,
      },
      text: dados.texto ?? "Olá, tudo bem?",
    },
  };
}

function payloadMensagem(
  waId: string,
  nome: string,
  id: string,
  texto: string,
  timestamp = String(Math.floor(new Date("2026-12-20T12:00:00Z").getTime() / 1000)),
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
                phone_number_id: "123456789",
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

test("17. dois clientes escrevem e cada tópico responde só ao seu cliente", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);

  assert.equal(
    (
      await tratar(
        requisicaoMeta(
          payloadMensagem("5521999998888", "Maria", "wamid.maria", "Oi"),
          ENV_ATENDIMENTO.META_APP_SECRET,
        ),
        amb.ctx,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await tratar(
        requisicaoMeta(
          payloadMensagem("5521888887777", "João", "wamid.joao", "Olá"),
          ENV_ATENDIMENTO.META_APP_SECRET,
        ),
        amb.ctx,
      )
    ).status,
    200,
  );

  const conversas = amb.banco.todos<any>(
    "SELECT * FROM conversas ORDER BY wa_id",
  );
  assert.equal(conversas.length, 2);
  assert.notEqual(conversas[0].topico_id, conversas[1].topico_id);
  assert.deepEqual(
    telegram.topicos.map((t) => t.name).sort(),
    ["João · 7777", "Maria · 8888"].sort(),
  );
  const maria = conversas.find((c) => c.wa_id === "5521999998888");
  const joao = conversas.find((c) => c.wa_id === "5521888887777");

  const primeira = await tratar(
    requisicaoTelegram(
      updateTexto({ texto: "Resposta para Maria", thread: maria.topico_id, updateId: 1 }),
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(primeira.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.to, "5521999998888");
  assert.equal(graph.mensagens[0].corpo.type, "text");
  assert.deepEqual(graph.mensagens[0].corpo.text, {
    body: "Resposta para Maria",
    preview_url: false,
  });
  assert.equal(telegram.reacoes.length, 1);
  assert.equal(telegram.reacoes[0].message_id, 601);
  assert.equal(telegram.reacoes[0].reaction[0].emoji, "👍");

  const segunda = await tratar(
    requisicaoTelegram(
      updateTexto({ texto: "Resposta para João", thread: joao.topico_id, updateId: 2 }),
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(segunda.status, 200);
  assert.equal(graph.mensagens.length, 2);
  assert.equal(graph.mensagens[1].corpo.to, "5521888887777");
  assert.equal(graph.mensagens[1].corpo.text.body, "Resposta para João");

  assert.equal(graph.mensagens.some((m) => m.corpo.to === "5521999998888" && m.corpo.text.body === "Resposta para João"), false);
});

test("18. janela de 24 h fechada não envia resposta e avisa no tópico", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950, "2026-12-19T12:00:00.000Z");

  const resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "Ainda dá tempo?" }), "segredo-teste"),
    amb.ctx,
  );

  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 1);
  assert.equal(telegram.enviados[0].message_thread_id, 950);
  assert.match(telegram.enviados[0].text, /24 h|janela/i);
});

test("19. equipe escreve // nota e nada vai ao cliente", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "// nota interna" }), "segredo-teste"),
    amb.ctx,
  );

  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 0);
});

test("comandos /problema e /resolvido gravam preferência e confirmam no tópico; desconhecido avisa", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  let resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "/problema", updateId: 10 }), "segredo-teste"),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  let pref = amb.banco.um<any>("SELECT * FROM preferencias");
  assert.equal(pref.telefone, "5521999998888");
  assert.ok(pref.problema_em);
  assert.equal(telegram.enviados.at(-1).message_thread_id, 950);
  assert.match(telegram.enviados.at(-1).text, /problema/i);

  resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "/resolvido", updateId: 11 }), "segredo-teste"),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  pref = amb.banco.um<any>("SELECT * FROM preferencias");
  assert.equal(pref.problema_em, null);
  assert.match(telegram.enviados.at(-1).text, /resolvido/i);

  const antes = telegram.enviados.length;
  resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "/desconhecido", updateId: 12 }), "segredo-teste"),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, antes + 1);
  assert.equal(telegram.enviados.at(-1).message_thread_id, 950);
  assert.match(telegram.enviados.at(-1).text, /desconhecido|não/i);
});

test("update do Telegram repetido não envia duas vezes", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);
  const update = updateTexto({ texto: "Mesma resposta", updateId: 55 });

  const a = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  const b = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);

  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.ok(amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'tg:55'"));
});

test("mensagem de quem não é atendente não sai e lista vazia avisa no tópico", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const intruso = await tratar(
    requisicaoTelegram(
      updateTexto({ texto: "Não pode sair", autorId: 99, updateId: 70 }),
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(intruso.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 0);

  const vazio = criarAmbiente({
    env: { ...ENV_ATENDIMENTO, TELEGRAM_ATENDENTES: "" },
  });
  const telegramVazio = servirTelegram(vazio.rede);
  const graphVazio = servirGraph(vazio);
  conversa(vazio, "5521999998888", 950);
  const resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "Oi", updateId: 71 }), "segredo-teste"),
    vazio.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graphVazio.mensagens.length, 0);
  assert.equal(telegramVazio.enviados.length, 1);
  assert.equal(telegramVazio.enviados[0].message_thread_id, 950);
  assert.match(telegramVazio.enviados[0].text, /TELEGRAM_ATENDENTES|atendente/i);
});

test("mensagem de bot é ignorada", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "vindo de bot", isBot: true }), "segredo-teste"),
    amb.ctx,
  );

  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 0);
});

test("ENTREGA=cartao avisa Meta desligada no tópico e não chama a Meta", async () => {
  const amb = criarAmbiente({
    env: { ...ENV_ATENDIMENTO, ENTREGA: "cartao" },
  });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const resposta = await tratar(
    requisicaoTelegram(updateTexto({ texto: "Oi" }), "segredo-teste"),
    amb.ctx,
  );

  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 1);
  assert.match(telegram.enviados[0].text, /Meta desligada/);
});

test("ENTREGA=teste só responde aos telefones de teste", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_ATENDIMENTO,
      ENTREGA: "teste",
      TESTE_TELEFONES: "21 99999-8888",
    },
  });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);
  conversa(amb, "5521888887777", 951);

  let resposta = await tratar(
    requisicaoTelegram(
      updateTexto({ texto: "Para teste", thread: 950, updateId: 80 }),
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.to, "5521999998888");

  resposta = await tratar(
    requisicaoTelegram(
      updateTexto({ texto: "Fora de teste", thread: 951, updateId: 81 }),
      "segredo-teste",
    ),
    amb.ctx,
  );
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(telegram.enviados.length, 1);
  assert.match(telegram.enviados[0].text, /teste/i);
});

test("equipe manda foto e documento por mídia da Meta com legenda e reação", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede, {
    arquivos: {
      "foto-grande": { file_path: "fotos/grande.jpg", file_size: 4 },
      doc: { file_path: "docs/nota.pdf", file_size: 4 },
    },
  });
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const updateFoto = {
    update_id: 200,
    message: {
      message_id: 701,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      caption: "Segue a foto",
      photo: [
        { file_id: "foto-pequena", width: 90, height: 90, file_size: 100 },
        { file_id: "foto-grande", width: 800, height: 600, file_size: 4 },
      ],
    },
  };
  let resposta = await tratar(requisicaoTelegram(updateFoto, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(graph.midias.length, 1);
  assert.equal(graph.mensagens.length, 1);
  assert.equal(graph.mensagens[0].corpo.type, "image");
  assert.equal(graph.mensagens[0].corpo.image.caption, "Segue a foto");
  assert.match(graph.mensagens[0].corpo.image.id, /^media-/);
  assert.equal(telegram.reacoes.at(-1).message_id, 701);

  const updateDoc = {
    update_id: 201,
    message: {
      message_id: 702,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      caption: "Contrato",
      document: {
        file_id: "doc",
        file_name: "contrato.pdf",
        mime_type: "application/pdf",
      },
    },
  };
  resposta = await tratar(requisicaoTelegram(updateDoc, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(graph.midias.length, 2);
  assert.equal(graph.mensagens.length, 2);
  assert.equal(graph.mensagens[1].corpo.type, "document");
  assert.equal(graph.mensagens[1].corpo.document.filename, "contrato.pdf");
  assert.equal(graph.mensagens[1].corpo.document.caption, "Contrato");
  assert.equal(telegram.reacoes.at(-1).message_id, 702);
});

test("outros tipos de resposta da equipe avisam que não foram enviados", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);

  const update = {
    update_id: 210,
    message: {
      message_id: 710,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      sticker: { file_id: "stk" },
    },
  };
  const resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(graph.mensagens.length, 0);
  assert.equal(telegram.enviados.length, 1);
  assert.equal(telegram.enviados[0].message_thread_id, 950);
  assert.match(telegram.enviados[0].text, /não foi enviad/i);
});

test("recusa da Meta avisa o motivo e sem resposta avisa para conferir, sempre 200", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede);
  let modo: "recusa" | "timeout" = "recusa";
  servirGraph(amb, () => {
    if (modo === "recusa") {
      return {
        status: 400,
        json: { error: { code: 131026, title: "Mensagem não entregue" } },
      };
    }
    const erro = new Error("tempo");
    erro.name = "TimeoutError";
    throw erro;
  });
  conversa(amb, "5521999998888", 950);

  const recusa = await tratar(
    requisicaoTelegram(updateTexto({ texto: "Primeira", updateId: 220 }), "segredo-teste"),
    amb.ctx,
  );
  assert.equal(recusa.status, 200);
  assert.match(telegram.enviados.at(-1).text, /A Meta recusou: 131026 Mensagem não entregue/);
  assert.equal(telegram.reacoes.length, 0);

  modo = "timeout";
  const timeout = await tratar(
    requisicaoTelegram(updateTexto({ texto: "Segunda", updateId: 221 }), "segredo-teste"),
    amb.ctx,
  );
  assert.equal(timeout.status, 200);
  assert.match(telegram.enviados.at(-1).text, /pode ter chegado; confira antes de repetir/);
});

test("arquivo acima de 20 MB da equipe não é enviado e avisa no tópico", async () => {
  const amb = criarAmbiente({ env: ENV_ATENDIMENTO });
  const telegram = servirTelegram(amb.rede, {
    arquivos: {
      gigante: { file_path: "docs/gigante.pdf", file_size: 21 * 1024 * 1024 },
    },
  });
  const graph = servirGraph(amb);
  conversa(amb, "5521999998888", 950);
  const update = {
    update_id: 230,
    message: {
      message_id: 720,
      message_thread_id: 950,
      chat: { id: -1001234567890, type: "supergroup" },
      from: { id: 42, first_name: "Lucas", is_bot: false },
      document: { file_id: "gigante", file_name: "gigante.pdf" },
    },
  };

  const resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(graph.midias.length, 0);
  assert.equal(telegram.enviados.length, 1);
  assert.match(telegram.enviados[0].text, /20 MB/);
});
