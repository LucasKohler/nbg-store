# WhatsApp da NBG Store: contrato técnico

Contrato do serviço descrito no [plano](plano.md). Itens com **(verificar)** não estão na documentação lida e são confirmados na construção.

## Visão geral

```
a cada 5 min
serviço ──consulta──► Nuvemshop
   ├──aviso──► Meta ──► cliente          (ENTREGA=meta)
   └──cartão─► Telegram ──toque──► WhatsApp atual ──► cliente   (ENTREGA=cartao, ou falha na Meta)

cliente ──► Meta ──► serviço ──► tópico no Telegram
equipe responde no tópico ──► serviço ──► Meta ──► cliente
```

- TypeScript em um Cloudflare Worker, com agendamento (cron) e banco D1. Tudo no plano grátis.
- API da Nuvemshop `2026-11`, com token de aplicativo sob medida e leitura em Pedidos, Clientes e Envio – ordens de entrega. Sem webhook da loja e sem OAuth.

| `ENTREGA` | Comportamento | Precisa do chip? |
|---|---|---|
| `cartao` (padrão) | Cartão com um toque | Não |
| `teste` | Número de teste da Meta, só para `TESTE_TELEFONES`; o resto vira cartão | Não |
| `meta` | Envio automático dos tipos em `AVISOS_AUTOMATICOS`; os demais viram cartão | Sim |

## Entradas

| Entrada | Função | Proteção |
|---|---|---|
| Cron `*/5 * * * *` | Ciclo principal | Interna |
| Cron `0 12 * * *` | Resumo das 9h (o cron usa UTC) | Interna |
| `POST /telegram` | Recebe o toque em **Enviei** e as respostas da equipe | Cabeçalho `X-Telegram-Bot-Api-Secret-Token` e `chat_id` igual ao do grupo |
| `GET /meta` | Verificação do webhook | `hub.verify_token` |
| `POST /meta` | Mensagens dos clientes e status de envio | `X-Hub-Signature-256` sobre os bytes originais, com o segredo do app |

Qualquer outra rota responde `404`.

## Ciclo

1. **Pedidos alterados:** `GET /orders?updated_at_min={cursor - 10 min}&aggregates=fulfillment_orders&per_page=200&fields=...`. O cursor só avança se o ciclo terminar bem, então uma falha se recupera sozinha.
2. **Pix:** pedidos pendentes das últimas 48 h.
3. **Alerta de 7 dias:** a cada hora, pedidos pagos, abertos e não despachados dos últimos 30 dias.
4. **Carrinho:** a cada 15 min, páginas recentes de `GET /checkouts`, comparadas por `id` com o banco. Não usar `since_id`: um carrinho que demora a aparecer pode ter `id` antigo.
5. **Avaliação:** uma vez por dia, às 10h, envios entregues há 5 dias.
6. Para cada aviso novo, gravar a chave e entregar pela Meta ou por cartão.

`fields` traz só o necessário, porque o plano grátis dá 10 ms de processamento por ciclo; esperar a rede não conta. **Formato visto na loja em 24/12/2026:** com `aggregates=fulfillment_orders`, os envios vêm na chave `fulfillments`; pedir `fulfillment_orders` em `fields` dá 404. A lista traz status, frete e rastreio, mas não as datas do envio; elas só vêm em `GET /orders/{id}`. Limite da API: 2 chamadas por segundo.

Na primeira execução, o cursor começa no momento atual e não gera avisos do passado.

## Avisos

Só entram pedidos com `origin` igual a `store` ou `mobile` (compra do site pelo celular) e `channel = "not-provided"`. Shopee, TikTok Shop e origem desconhecida ficam de fora, inclusive do alerta, porque têm prazo e canal próprios.

| Aviso | Condição | Chave única |
|---|---|---|
| `rastreio` | Envio `DISPATCHED` com código | `fo:{id}:rastreio:{codigo}` |
| `motoboy` | Envio `DISPATCHED` com frete em `FRETES_MOTOBOY` | `fo:{id}:motoboy` |
| `retirada` | Envio `pickup` em `READY_FOR_PICKUP` | `fo:{id}:retirada` |
| `pix` | Pix pendente, não cancelado, ainda válido | `pedido:{id}:pix` |
| `alerta48h` | `paid_at` há mais de 7 dias, frete `ship`, sem despacho | `pedido:{id}:alerta48h` |
| `carrinho` | Ver "Carrinho e avaliação" | `checkout:{id}` |
| `avaliacao` | Ver "Carrinho e avaliação" | `pedido:{id}:avaliacao` |

- A chave usa o envio (`fulfillment_order`), porque um pedido pode sair em dois pacotes. Com o código na chave, a correção de um rastreio errado gera novo cartão.
- **Pix:** sai 30 min após o pedido quando a validade passa de 60 min; com validade de 30 a 60 min, sai 15 min antes de vencer; abaixo de 30 min, não sai. A validade vem de `PIX_VALIDADE_MIN`, igual à do painel. O Pix aparece como `pix` em `payment_details.method` (conferido em pedidos reais).
- **Sem telefone válido:** o cartão sai sem o botão, com o aviso "sem telefone, use o e-mail".

## Carrinho e avaliação

Só saem com `ENTREGA=meta` ou `teste`. Nunca viram cartão.

**Carrinho**, categoria marketing. Reler o checkout logo antes e enviar só se:

- `storefront` igual a `store` ou `mobile`, `completed_at` vazio e criado há menos de 24 h;
- a `quantity` de cada produto do checkout relido é inteiro maior que zero (número ou texto), sem algum produto inválido; a soma das peças escolhe o modelo: 1 peça usa `carrinho_abandonado_1_peca`, 2 ou mais usam `carrinho_abandonado_combo`;
- tem telefone e e-mail. O aceite da loja fala só de e-mail e não é consultado: o lembrete sai por padrão e o cliente sai pelo próprio WhatsApp (decisão do Lucas, 29/12/2026);
- não há pedido posterior com o mesmo e-mail ou telefone;
- o cliente não pediu para sair e não recebeu marketing nas últimas 48 h;
- são entre 8h e 21h. Fora disso, espera;
- o gasto do mês, contado por `TARIFA_MARKETING` a cada envio, fica dentro de `TETO_MARKETING_MES`.

O envio usa `POST /{META_PHONE_NUMBER_ID}/marketing_messages`, porque o marketing pela rota comum acaba em 2027. Exige aceitar os termos dessa API no painel do app.

**Avaliação**, categoria definida em `CATEGORIA_AVALIACAO` conforme a aprovação da Meta. Enviar só se:

- todos os envios do pedido estão `DELIVERED`, e o último foi entregue há 5 a 8 dias;
- o pedido não foi cancelado nem reembolsado;
- o cliente não está marcado com `/problema` no Telegram nem pediu para sair;
- são entre 10h e 19h;
- se a categoria for marketing, valem também o aceite, o intervalo de 48 h e o teto.

Se a transportadora não informar a entrega, a avaliação não sai **(verificar)**.

**Saída:** o botão *Não quero mais ofertas*, ou a mensagem `SAIR` sem diferença de maiúsculas, espaços ou ponto final, grava a saída e recebe uma confirmação. Carrinho e avaliação param; os avisos de pedido continuam. A mensagem também aparece no tópico.

**Medição:** um carrinho conta como recuperado se o mesmo cliente fez um pedido pago em até 3 dias após o lembrete. O resumo de segunda-feira mostra envios, recuperados, valor e gasto estimado.

## Envio pela Meta

1. Gravar a chave do aviso.
2. Reler o pedido e confirmar que a condição ainda vale.
3. `POST /{META_PHONE_NUMBER_ID}/messages` com o modelo e a chave em `biz_opaque_callback_data`.
4. Guardar o `wamid`. O webhook de status atualiza o resultado e nunca volta para um estado anterior.

| Resultado | O que fazer |
|---|---|
| Limite (429) ou erro 5xx | Tentar no próximo ciclo, até 3 vezes; depois, cartão. Carrinho e avaliação são descartados |
| Outra recusa, ou status `failed` | Cartão para envio manual, com o motivo. Carrinho e avaliação são descartados e contados no resumo |
| Sem resposta | Marcar `incerto` e avisar a equipe. **Não reenviar nem abrir cartão com botão:** o cliente pode ter recebido |

Rastreio, motoboy e retirada saem das 8h às 22h; fora disso, esperam as 8h. O lembrete de Pix sai a qualquer hora, porque vence.

### Modelos

Todos em `pt_BR`. Os quatro primeiros são de **utilidade**. Modelo não pode começar nem terminar com variável, e texto promocional vira marketing, nove vezes mais caro.

**`pedido_despachado_rastreio`**
> Oi, {{1}}! Seu pedido {{2}} da NBG Store foi postado. Código de rastreio: {{3}}. Acompanhe em {{4}} e, se precisar, responda esta mensagem.

**`pedido_saiu_entregador`**
> Oi, {{1}}! Seu pedido {{2}} da NBG Store saiu com o entregador e chega ainda hoje. Tem alguém para receber?

**`pedido_pronto_retirada`**
> Oi, {{1}}! Seu pedido {{2}} da NBG Store está pronto para retirada em Nova Iguaçu. Horário e endereço: {{3}}. Leve um documento com foto.

**`pix_pendente`**
> Oi, {{1}}! O Pix do seu pedido {{2}}, no valor de {{3}}, ainda está em aberto. Se já pagou, pode ignorar esta mensagem.

**`avaliacao_pedido`** · enviar como utilidade
> Oi, {{1}}! Seu pedido {{2}} da NBG Store chegou há alguns dias. O que achou do tecido, da estampa e do tamanho? Responda aqui com a sua avaliação. Se tiver uma foto usando, melhor ainda!

O modelo do carrinho é escolhido pela soma de `quantity` dos produtos do checkout relido: 1 peça usa `carrinho_abandonado_1_peca`; 2 ou mais usam `carrinho_abandonado_combo`.

**`carrinho_abandonado_1_peca`** · marketing · botões *Voltar ao carrinho* e *Não quero mais ofertas*
> Olá, {{1}}! Vimos que você deixou {{2}} no seu carrinho na NBG Store. 🛒
>
> Para te ajudar a fechar, liberamos *5% OFF* nessa peça com o cupom *VOLTA5*, e ainda soma com 5% OFF no Pix!
>
> Se ficou alguma dúvida sobre tamanho ou frete, é só responder por aqui. (Para não receber ofertas, responda SAIR.)

**`carrinho_abandonado_combo`** · marketing · botões *Voltar ao carrinho* e *Não quero mais ofertas*
> Olá, {{1}}! Seus itens ({{2}}) continuam no seu carrinho na NBG Store. 🛒
>
> Seu *desconto progressivo automático* (até 20% OFF) já está no pedido, e no Pix você ganha mais *5% OFF*!
>
> Ficou com alguma dúvida sobre medidas ou frete? É só responder esta mensagem que a gente te ajuda. (Para não receber ofertas, responda SAIR.)

O botão *Voltar ao carrinho* usa `abandoned_checkout_url`. O começo do endereço é fixo no modelo: `https://www.nbgstore.com.br/` (conferido no painel em 24/12/2026).

## Atendimento pelo Telegram

**Cliente escreve:**

1. Conferir a assinatura e ignorar `wamid` já visto. A Meta pode repetir a entrega.
2. Achar o tópico do cliente ou criar um, com nome e final do telefone. A primeira mensagem do tópico traz os últimos avisos enviados a ele.
3. Copiar a mensagem para o tópico. Texto, foto, áudio, vídeo e documento; outros tipos viram uma nota.
4. Responder `200` à Meta só depois de copiar. Se o Telegram falhar, responder `500` para a Meta reenviar.

**Equipe responde no tópico:**

1. Aceitar só mensagens do grupo configurado e de `TELEGRAM_ATENDENTES`.
2. Janela de 24 h fechada: não enviar e avisar no tópico.
3. Enviar texto, foto ou documento. Reagir com ✅ quando a Meta aceitar; se recusar, escrever o motivo no tópico.
4. Mensagem que começa com `//` é conversa interna e não vai ao cliente.
5. `/problema` marca o cliente e impede o pedido de avaliação; `/resolvido` desmarca. Nenhum dos dois vai ao cliente.

Não há resposta automática a dúvidas. O telefone usado para responder é o `wa_id` recebido da Meta, que pode diferir do cadastro no nono dígito. Se a Meta enviar só o identificador do usuário, sem telefone, usar esse identificador **(verificar)**.

## Cartão

Usado antes da virada e quando a Meta recusa um envio.


```
Rastreio · pedido #1042
Maria · Oversized Scorpion P

[Enviar no WhatsApp]  [Enviei]
```

- **Enviar no WhatsApp:** link `https://wa.me/{telefone}?text={mensagem}`, com o telefone só em números, começando por 55, e o texto codificado.
- **Enviei:** marca no banco e troca o cartão por "Enviado por Fulano às 14:32". O robô não tem como saber se a mensagem saiu de fato; vale a marcação.
- Entre 22h e 8h, o cartão chega sem som.
- O alerta de 7 dias não tem botão de WhatsApp.

### Mensagens

O texto abre no WhatsApp e pode ser ajustado antes de enviar.

**rastreio**
> Oi, {nome}! Seu pedido {numero} da NBG Store foi postado. Código: {codigo}. Acompanhe aqui: {link}. Qualquer dúvida, é só chamar!

**motoboy**
> Oi, {nome}! Seu pedido {numero} da NBG Store saiu com o entregador e chega ainda hoje. Tem alguém para receber?

**retirada**
> Oi, {nome}! Seu pedido {numero} da NBG Store está pronto para retirada em Nova Iguaçu. {instrucoes}

**pix**
> Oi, {nome}! Vi que o Pix do pedido {numero}, de {valor}, ainda está em aberto. Ficou com alguma dúvida ou quer ajuda para concluir?

O link de pagamento do Pix fica fora até confirmar que a API o fornece **(verificar)**.

## Banco

```sql
create table avisos (
  chave        text primary key,       -- impede repetição
  tipo         text not null,
  pedido       text not null,          -- número do pedido
  origem_id    text not null,          -- id do pedido ou do checkout na Nuvemshop, para reler antes de entregar
  criado_em    text not null,
  mudou_em     text not null,          -- última mudança de situação
  mensagem_id  integer,                -- cartão no Telegram; vazio = ainda não saiu
  telefone     text,                   -- só quando sai pela Meta
  wamid        text unique,
  situacao     text not null default 'novo',
                                       -- novo, enviando, enviado, entregue, lido, falhou, incerto, descartado
  tentativas   integer not null default 0,
  enviado_em   text,
  enviado_por  text,                   -- nome de quem tocou, ou 'automatico'
  custo        real not null default 0, -- estimado; soma do mês controla o teto
  recuperado   text                    -- ID (Nuvemshop) do pedido feito após o lembrete
);

create table conversas (
  wa_id            text primary key,
  topico_id        integer not null unique,
  ultima_recebida  text not null       -- controla a janela de 24 h
);

create table preferencias (
  telefone     text primary key,       -- formato internacional, com o nono dígito normalizado
  saiu_em      text,                   -- não quer mais ofertas
  problema_em  text                    -- marcado com /problema
);

create table recebidas (
  wamid        text primary key,       -- impede mensagem repetida no tópico
  recebida_em  text not null
);

create table estado (
  nome   text primary key,             -- 'cursor', 'ultimo_ciclo'
  valor  text not null
);
```

O banco guarda telefone, mas não nome, e-mail nem conteúdo de conversa. Limpeza diária: `recebidas` após 8 dias, porque a Meta pode reenviar por até 7; `avisos` e `conversas` após 90 dias sem uso. `preferencias` fica, porque é ela que impede novo envio a quem saiu.

A chave é gravada antes da entrega. No cartão, se o Telegram falhar, `mensagem_id` fica vazio e o próximo ciclo tenta de novo, relendo o pedido. Um cartão repetido é aceitável; um aviso perdido, não.

## Código

```ts
type Tipo = "rastreio" | "motoboy" | "retirada" | "pix" | "alerta48h"
  | "carrinho" | "avaliacao";

interface Aviso {
  chave: string;
  tipo: Tipo;
  pedido: string;
  telefone: string | null;
  texto: string;
}

/** Pura e testável: decide os avisos a partir do pedido lido da API. */
function avisosDoPedido(pedido: Pedido, config: Config, agora: Date): Aviso[];

/** Duas implementações: cartão no Telegram e envio pela Meta. */
type Entregar = (aviso: Aviso) => Promise<void>;
```

## Configuração

- **Segredos:** `NUVEMSHOP_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_SEGREDO`, `META_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`.
- **Valores comuns:** `ENTREGA`, `AVISOS_AUTOMATICOS`, `TESTE_TELEFONES`, `NUVEMSHOP_LOJA_ID`, `META_PHONE_NUMBER_ID`, `TELEGRAM_CHAT_ID`, `TELEGRAM_ATENDENTES`, `PIX_VALIDADE_MIN`, `FRETES_MOTOBOY`, `INSTRUCOES_RETIRADA`, `TETO_MARKETING_MES` (30), `TARIFA_MARKETING` (0,3217), `CATEGORIA_AVALIACAO`.

Nome, telefone e tokens nunca vão para o log.

**Monitoramento:** três ciclos seguidos com erro geram um aviso no grupo. O resumo das 9h chega todo dia, mesmo vazio: se não chegar, o robô parou.

## Testes de aceite

1. WHEN o mesmo pedido é lido em vários ciclos THEN sai um único cartão por aviso.
2. WHEN o pedido vem de marketplace ou de origem desconhecida THEN nenhum cartão sai.
3. WHEN o pedido é despachado sem código e o código entra depois THEN o cartão sai quando o código aparece.
4. WHEN o pedido sai em dois pacotes THEN sai um cartão por código.
5. WHEN o Pix é pago antes do horário do lembrete THEN o cartão não sai.
6. WHEN um pedido passa de 7 dias pago e sem despacho THEN sai um único alerta.
7. WHEN a Nuvemshop está fora do ar por uma hora THEN nenhum aviso se perde na volta.
8. WHEN o Telegram falha THEN o cartão sai no ciclo seguinte.
9. WHEN alguém toca em **Enviei** THEN o cartão mostra quem enviou e sai do resumo das 9h.
10. WHEN `POST /telegram` chega sem o segredo ou de outro grupo THEN é recusado.
11. WHEN o nome tem acento, `&` ou emoji THEN a mensagem abre correta no WhatsApp.
12. WHEN a Meta não responde a tempo THEN o aviso fica `incerto` e não é reenviado.
13. WHEN a Meta recusa o envio THEN sai um cartão com o motivo.
14. WHEN `ENTREGA=cartao` THEN nenhuma chamada é feita à Meta.
15. WHEN a assinatura do `POST /meta` é inválida THEN a resposta é `401` e nada chega ao Telegram.
16. WHEN a Meta repete uma mensagem THEN ela aparece uma vez no tópico.
17. WHEN dois clientes escrevem THEN cada um tem seu tópico, e a resposta vai só para o cliente certo.
18. WHEN a janela de 24 h fechou THEN a resposta não é enviada e o tópico avisa.
19. WHEN a equipe escreve `// nota` THEN nada vai ao cliente.
20. WHEN o pedido é despachado às 2h com `ENTREGA=meta` THEN a mensagem sai às 8h.
21. WHEN o cliente não marcou ofertas por e-mail ou não tem cadastro THEN o lembrete de carrinho sai.
22. WHEN o cliente compra antes do lembrete THEN o lembrete não sai.
23. WHEN o cliente responde `sair` ou toca no botão THEN não recebe mais carrinho nem avaliação e continua recebendo avisos de pedido.
24. WHEN o próximo lembrete passaria do teto do mês THEN ele não sai, e a equipe é avisada uma vez.
25. WHEN o mesmo cliente abandona dois carrinhos em 48 h THEN recebe um só lembrete.
26. WHEN o cliente está marcado com `/problema` THEN o pedido de avaliação não sai.
27. WHEN o pedido chegou há 5 dias em dois pacotes THEN sai um único pedido de avaliação.
28. WHEN o checkout tem 1 produto com `quantity` 1 THEN sai `carrinho_abandonado_1_peca`.
29. WHEN o checkout tem 1 produto com `quantity` 2 THEN sai `carrinho_abandonado_combo`.
30. WHEN o checkout tem 2 produtos com `quantity` 1 cada THEN sai `carrinho_abandonado_combo`.
31. WHEN `quantity` vem como texto "1" THEN sai `carrinho_abandonado_1_peca`; "3" sai `carrinho_abandonado_combo`.
32. WHEN um produto está sem `quantity` ou com 0, negativa, decimal ou não numérica THEN nada é enviado e a linha fica descartada com custo 0.
33. WHEN o carrinho tinha 1 peça na gravação e 2 na releitura THEN sai `carrinho_abandonado_combo`.
34. WHEN o ciclo roda de novo depois do envio THEN não há segundo envio para o mesmo checkout.
35. WHEN sai por qualquer um dos dois modelos THEN o corpo tem 2 parâmetros e os dois botões de hoje.

## Fatias

1. Leitura dos pedidos, filtro de origem e alerta de 7 dias no Telegram.
2. Cartões com botão de WhatsApp, **Enviei** e resumo das 9h.
3. Envio pela Meta e status, com o número de teste.
4. Atendimento pelo Telegram, com o número de teste.
5. Carrinho, avaliação, saída, teto e medição.

As cinco podem ser feitas antes de o chip estar ativo. O código fica em `whatsapp/`, neste repositório, com PR próprio para a `dev`.

## Decisões da construção

- **Sem dependência.** O código usa só o que o Worker já tem. Os testes rodam em `npm test` com o TypeScript nativo do Node, D1 simulado sobre `node:sqlite` e `fetch` falso. O `wrangler` roda por `npx` e não entra no `package.json`.
- **Sem segredo, o robô fica parado.** Faltando `NUVEMSHOP_TOKEN`, `NUVEMSHOP_LOJA_ID`, `TELEGRAM_BOT_TOKEN` ou `TELEGRAM_CHAT_ID`, o ciclo não faz nada, não grava cursor e não conta erro. Faltando o segredo de uma entrada, ela recusa tudo. Assim dá para publicar antes de as contas existirem.
- **`/id`:** só enquanto `TELEGRAM_CHAT_ID` está vazio, `/id` em um grupo responde com o id do grupo e o de quem escreveu. É como descobrir os dois valores. O segredo do cabeçalho continua exigido.
- **Webhook do Telegram:** com `URL_PUBLICA` preenchida, o próprio robô registra `{URL_PUBLICA}/telegram` com `TELEGRAM_SEGREDO`, uma vez por URL. Isso não depende de `TELEGRAM_CHAT_ID`, porque o `/id` precisa dele. Ninguém precisa ver o segredo.
- **Envio pela Meta em dois passos:** a linha passa de `novo` para `enviando` em um só comando, e só quem conseguiu a troca envia. Linha parada em `enviando` há mais de 10 min vira `incerto`.
- **Lista vazia:** a Nuvemshop responde `404` com "Last page is 0" quando não há resultado. Isso é lista vazia, não erro.
- **Limite por ciclo:** até 10 entregas; o resto sai no ciclo seguinte. O plano grátis permite 50 chamadas externas por ciclo.
- **Aviso que deixou de valer** na releitura (pago, cancelado, já enviado) vira `descartado`.
