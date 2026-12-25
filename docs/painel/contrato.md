# Painel da NBG Store: contrato técnico

Contrato do painel descrito no [plano](plano.md). Itens com **(verificar)** são confirmados na construção.

> **Revisão de 24/12/2026.** A primeira entrega é a proposta `openspec/changes/painel-lucro/`. Onde ela e este documento divergirem, vale a proposta. O que mudou:
> - a peça é identificada pelo código do produto na Nuvemshop, e não pelo SKU, que quase não existe na loja;
> - a taxa do Nuvem Pago incide sobre o total pago, com o frete **(verificar)**;
> - os gráficos são SVG próprio, sem `chart.js`: não há dependência nova;
> - a Shopee entra por planilha até a conta passar para o CNPJ. A parte de API abaixo vale para depois;
> - as tabelas de fechamento, ajustes, gastos e vínculos nascem nas propostas que as usam;
> - a ordem das fatias no fim deste documento foi substituída pela da proposta.

## Visão geral

```
cron a cada 15 min ──► fila por até 5min ──► D1 ──► API interna ──► telas
                                              ▲
catálogo e planilhas ──► importação ──────────┘
                                              └──► avisos no Telegram
```

- TypeScript em um Cloudflare Worker próprio, `nbg-painel`, com banco D1 próprio. Código em `painel/`, neste repositório.
- Telas em HTML, CSS e TypeScript, servidas pelo mesmo Worker. Dependência de produção: `chart.js`.
- Nada é compartilhado com `whatsapp/` além da conta, do bot e do grupo do Telegram. O painel só envia mensagens; o webhook do bot continua do WhatsApp.
- A conta grátis aceita 5 crons. O WhatsApp usa 2, e o painel usa 2.

## Entradas

| Entrada | Função | Proteção |
|---|---|---|
| Cron `*/15 * * * *` | Executa as tarefas da fila que estão na hora, por até 5 minutos | Interna |
| Cron `0 9 * * *` | Enfileira as leituras diárias (6h em Brasília) | Interna |
| Telas e `/api/*` | Consulta e ajustes | Cloudflare Access em todo o Worker |
| `/conectar/shopee` | Retorno da autorização | Access, `state` de uso único |

Não há rota pública. O Worker recusa requisição sem identidade do Access, mesmo que a proteção seja desligada por engano. Toda gravação registra o e-mail de quem fez.

## Leitura das fontes

A conta está no plano pago desde 25/12/2026: as leituras passavam dos 10 ms de processamento do plano grátis. Cada leitura continua pequena, para não perder trabalho se parar no meio nem passar do ritmo aceito pela loja:

- uma tarefa de cada vez, de uma só fonte, por até 5 minutos em cada execução;
- páginas de até 50 itens, só com os campos necessários;
- o cursor avança depois de gravar a página. Repetir uma página não duplica nada;
- falha repete na próxima vez. Três falhas seguidas geram um aviso.

| Fonte | Frequência | Chamada | Observações |
|---|---|---|---|
| Nuvemshop | 1 h | `GET /2026-11/{loja}/orders?updated_at_min=…&aggregates=fulfillment_orders,transactions` | 2 chamadas por segundo. `User-Agent` com nome e contato |
| Shopee, pedidos | 1 h | `v2.order.get_order_list` e `get_order_detail` | O prazo vem em `ship_by_date` **(verificar)** |
| Shopee, valores | Diária, até liquidar | `v2.payment.get_escrow_detail_batch` | `escrow_amount` pode mudar até o pedido terminar |
| YouTube | Diária | `playlistItems.list` e `videos.list` | 1 unidade por chamada, de 10 mil por dia |
| Instagram | Diária | `/{conta}/media` e `/{media}/insights` | Dados atrasam até 48 h. Story só fica disponível por 24 h |
| TikTok | Diária | `/v2/video/list/` | No modo de testes **(verificar)**. Alternativa: digitação |
| Meta Ads | Diária | `/{conta}/insights` | Relê os últimos 7 dias, porque a atribuição muda |
| Google Ads | Diária | `GoogleAdsService.SearchStream` | 2.880 operações por dia no nível inicial |
| TikTok Shop | Manual | Planilha de repasses | Formato definido a partir de um arquivo real |

**Acesso da Shopee:** o `access_token` dura 4 h. O `refresh_token` dura 30 dias, só serve uma vez e é trocado a cada uso. Só a tarefa da Shopee renova, e grava o par novo antes de qualquer outra chamada. Perder o par obriga o dono a autorizar de novo. Os tokens ficam no D1 cifrados com uma chave guardada nos segredos do Worker.

**Lista de IPs da Shopee:** não cadastrar. Ela serve para liberar dados do comprador, que o painel não usa.

## Regras de cálculo

Valores em **centavos inteiros**. Cada taxa é arredondada uma vez, para o centavo mais próximo. Datas no fuso de São Paulo.

1. **Receita** é o valor dos produtos após descontos dados pela loja. Subsídio pago pelo canal não reduz a receita.
2. **Taxa** começa `estimada`, pela tabela vigente na data do pedido, e vira `confirmada` quando o canal informa o valor. A estimativa é mantida para comparação.
3. **Custo** é o vigente na data do pagamento. Mudar um custo não altera pedidos antigos.
4. **Busca do custo:** exceção da peça, depois tipo da peça. Sem custo, o pedido fica `incompleto`: aparece na lista, mas fora da soma do lucro, com a contagem visível.
5. **Kit** soma o custo das peças e uma embalagem.
6. **Embalagem** é uma por pedido.
7. **Frete da loja** vem de `fulfillment_order.shipping.merchant_cost` **(verificar)**. Sem o dado, é digitado. Em marketplace, vale o que o canal descontou.
8. **Imposto** é a alíquota vigente sobre a receita; em regime fixo, entra como gasto do mês.
9. **Cancelado antes do envio:** receita, taxa e custo zero.
10. **Devolvido:** receita zero. O custo permanece até alguém marcar que a peça voltou para venda.
11. **Pedido de marketplace que também apareça na Nuvemshop** conta uma vez, pelo canal de origem.
12. **Mês fechado** não muda. Diferença posterior vira ajuste no mês aberto.

### Tabelas iniciais

| Canal | Faixa | Percentual | Fixo |
|---|---|---|---|
| Shopee CNPJ | até R$ 79,99 | 20% | R$ 4,50 |
| | R$ 80 a R$ 99,99 | 14% | R$ 16 |
| | R$ 100 a R$ 199,99 | 14% | R$ 20 |
| | a partir de R$ 200 | 14% | R$ 26 |
| TikTok Shop | abaixo de R$ 50 | 10% | R$ 4 |
| | a partir de R$ 50 | 6% | R$ 6 |
| | frete grátis, opcional | 6%, até R$ 50 por item | — |
| Nuvem Pago | Pix | 0,99% | — |
| | cartão, Impulso, 30 dias | 3,69% | R$ 0,35 |

A taxa fixa é por item. Abaixo de R$ 9, a Shopee cobra metade do preço como fixo. O parcelamento sem juros sai do painel do Nuvem Pago. O valor de R$ 0,35 vem de terceiros **(verificar)**.

## Banco

```sql
create table pecas (
  sku       text primary key,          -- SAM-JOE-HIGASHI, KIT-TRA-...
  nome      text not null,
  tipo      text not null,             -- tradicional, oversized, samurai, kit
  serie     text,
  qtd_pecas integer not null default 1 -- 2 no kit de duas
);

create table vinculos (                -- a mesma peça em cada canal
  canal      text not null,
  externo_id text not null,            -- id da variação no canal
  sku        text not null references pecas(sku),
  primary key (canal, externo_id)
);

create table custos (
  id         integer primary key,
  alvo       text not null,            -- 'tipo:samurai', 'sku:...', 'embalagem', 'imposto'
  valor      integer not null,         -- centavos; no imposto, centésimos de 1%
  vale_desde text not null,
  criado_por text not null,
  criado_em  text not null
);

create table taxas (
  id         integer primary key,
  canal      text not null,
  regra      text not null,            -- 'comissao', 'frete_gratis', 'pix', 'cartao_1x'...
  preco_min  integer not null default 0,
  percentual integer not null,         -- centésimos de 1%: 1400 = 14%
  fixo       integer not null default 0,
  teto       integer,
  vale_desde text not null,
  criado_por text not null
);

create table pedidos (
  id                text primary key,  -- 'shopee:2412...'
  canal             text not null,
  numero            text not null,
  situacao          text not null,
  criado_em         text not null,
  pago_em           text,
  postar_ate        text,
  enviado_em        text,
  liquidado_em      text,
  receita           integer not null,
  frete_cliente     integer not null default 0,
  frete_loja        integer,
  forma_pagamento   text,
  parcelas          integer,
  cupom             text,
  campanha          text,
  lucro             integer,           -- vazio = incompleto
  atualizado_em     text not null
);
create index pedidos_pago on pedidos (pago_em, canal);

create table itens (
  pedido_id  text not null references pedidos(id),
  linha      integer not null,
  externo_id text not null,
  sku        text,                     -- vazio = sem vínculo
  quantidade integer not null,
  valor      integer not null,         -- total da linha após descontos
  custo      integer,
  voltou     integer not null default 0,
  primary key (pedido_id, linha)
);

create table lancamentos (             -- taxas, afiliado, ajustes do pedido
  pedido_id  text not null references pedidos(id),
  tipo       text not null,
  estimado   integer,
  confirmado integer,
  primary key (pedido_id, tipo)
);

create table gastos (                  -- anúncios e gastos fixos
  id         integer primary key,
  dia        text not null,
  tipo       text not null,            -- 'anuncio' ou 'fixo'
  origem     text not null,            -- 'meta', 'google', 'manual'
  chave      text not null,            -- campanha ou descrição
  canal      text,                     -- vazio = loja toda
  valor      integer not null,
  unique (dia, origem, chave)
);

create table posts (
  id           text primary key,       -- 'instagram:178...'
  rede         text not null,
  publicado_em text not null,
  titulo       text,
  link         text not null
);

create table post_pecas (
  post_id text not null references posts(id),
  alvo    text not null,               -- 'sku:...' ou 'serie:...'
  primary key (post_id, alvo)
);

create table medidas (                 -- totais acumulados, um registro por dia
  post_id           text not null references posts(id),
  dia               text not null,
  views             integer,
  curtidas          integer,
  comentarios       integer,
  compartilhamentos integer,
  salvos            integer,
  alcance           integer,
  tempo_medio_ms    integer,
  primary key (post_id, dia)
);

create table fechamentos (
  mes         text primary key,        -- '2027-01'
  resumo      text not null,           -- JSON com os totais e a fórmula usada
  fechado_por text not null,
  fechado_em  text not null
);

create table ajustes (                 -- diferença de um mês já fechado
  id        integer primary key,
  mes       text not null,             -- mês aberto que recebe o ajuste
  pedido_id text references pedidos(id),
  valor     integer not null,
  motivo    text not null
);

create table tarefas (
  fonte       text primary key,
  cursor      text,
  proxima_em  text not null,
  falhas      integer not null default 0,
  ultimo_erro text,
  ultima_ok   text
);

create table conexoes (
  fonte      text primary key,
  dados      text not null,            -- cifrado
  expira_em  text,
  renovar_em text                      -- prazo que depende de uma pessoa
);
```

O banco não tem campo para dado pessoal do cliente. A leitura descarta esses campos antes de gravar.

Posts com mais de 90 dias passam a ser lidos uma vez por semana, para poupar chamadas e gravações.

## Avisos no Telegram

| Aviso | Condição |
|---|---|
| Prazo da Shopee | Faltam 24 h para `postar_ate` e o pedido não foi enviado. Repete uma vez, com 6 h |
| Fonte parada | Três falhas seguidas, ou 24 h sem leitura |
| Acesso vencendo | 15 dias antes de `renovar_em`; repete com 3 dias |
| Taxa divergente | Confirmado difere do estimado em mais de R$ 1 em 3 pedidos seguidos do canal |

Os avisos levam o número do pedido e nunca dados do cliente. O alerta de 48 h do site continua no serviço de WhatsApp.

## Núcleo testável

```ts
type Centavos = number;

interface Resultado {
  receita: Centavos;
  freteCliente: Centavos;
  taxas: { tipo: string; valor: Centavos; origem: "estimado" | "confirmado" }[];
  custoPecas: Centavos | null;   // null = falta custo ou vínculo
  embalagem: Centavos;
  freteLoja: Centavos;
  imposto: Centavos;
  lucro: Centavos | null;
}

/** Pura: sem rede, sem banco e sem relógio. */
function calcularPedido(pedido: Pedido, tabelas: Tabelas): Resultado;

/** Cada canal traduz a resposta da API para o mesmo formato. */
interface Fonte {
  ler(cursor: string | null): Promise<{ pedidos: Pedido[]; proximo: string | null }>;
}
```

A importação de planilha também implementa `Fonte`. Se a API da Shopee for negada, a planilha entra no lugar sem mudar o resto.

## Testes de aceite

Custos dos testes 1 a 4: tradicional R$ 35, oversized R$ 55, embalagem R$ 7,50, imposto 4%.

1. WHEN uma tradicional é vendida a R$ 99,90 na Shopee THEN a taxa é R$ 29,99 e o lucro é R$ 23,41.
2. WHEN um kit de 2 tradicionais é vendido a R$ 189,90 na Shopee THEN a taxa é R$ 46,59, há uma só embalagem e o lucro é R$ 58,21.
3. WHEN uma tradicional é vendida a R$ 99,90 no TikTok Shop, com frete grátis e sem afiliado THEN a taxa é R$ 17,98 e o lucro é R$ 35,42.
4. WHEN uma oversized é vendida no site a R$ 124,90, no cartão em 1x, com frete zero para os dois lados THEN a taxa é R$ 4,96 e o lucro é R$ 52,44.
5. WHEN a mesma página de pedidos é lida duas vezes THEN nada se duplica e o lucro não muda.
6. WHEN o canal confirma a taxa THEN o lucro usa o valor confirmado, e a estimativa continua visível.
7. WHEN falta custo ou vínculo THEN o pedido fica incompleto e fora da soma, e a tela mostra quantos estão assim.
8. WHEN o custo de um tipo muda THEN pedidos pagos antes da mudança mantêm o lucro.
9. WHEN um pedido é cancelado antes do envio THEN seu lucro é zero.
10. WHEN um pedido é devolvido após o envio THEN a receita é zero e o custo permanece.
11. WHEN um pedido de mês fechado é estornado THEN o mês fechado não muda e o ajuste aparece no mês aberto.
12. WHEN o mesmo pedido chega pela Shopee e pela Nuvemshop THEN ele conta uma vez, na Shopee.
13. WHEN faltam 24 h para o prazo da Shopee e o pedido não saiu THEN sai um aviso, uma única vez para esse marco.
14. WHEN uma fonte falha THEN as outras continuam, e o cursor dela não avança.
15. WHEN a Shopee troca o `refresh_token` THEN o par novo é gravado antes da próxima chamada.
16. WHEN uma requisição chega sem identidade do Access THEN a resposta é `403`.
17. WHEN a resposta de um canal traz nome, telefone, endereço ou CPF THEN nada disso chega ao banco nem ao log.
18. WHEN a planilha tem uma linha inválida THEN nada é importado, e a tela mostra a linha e o motivo.
19. WHEN um post é lido em dois dias THEN a tela mostra o ganho entre eles, e não a soma dos totais.
20. WHEN uma rede não informa uma métrica THEN a tela mostra "sem dado", e não zero.

## Fatias

Trilha **Completa**, porque envolve dinheiro. Uma fatia por PR para a `dev`.

| Onda | Fatia | Depende de |
|---|---|---|
| 1 | Base: Worker, Access, banco, fila, importação do catálogo | Etapa 0 |
| 2 | Motor de cálculo, com testes escritos antes por outro worker (1 a 4, 6 a 10) | Base |
| 2 | Leitura da Nuvemshop (5, 14, 17) | Base |
| 3 | Telas Hoje, Pedidos, Produtos e Ajustes | Onda 2 |
| 4 | Shopee: autorização, pedidos, valores e aviso de prazo (12, 13, 15) | Onda 2 |
| 4 | Conteúdo: YouTube, Instagram, TikTok e tela (19, 20) | Base |
| 5 | Fechamento, gastos fixos, ajustes e exportação (11) | Ondas 3 e 4 |
| 6 | Anúncios da Meta e do Google | Onda 5 |
| 6 | Planilha do TikTok Shop (18) | Onda 5 |

- **Dependências novas:** `chart.js`.
- **Migração:** banco novo; nenhum banco existente muda.
- **Como desfazer:** apagar o Worker e o banco. Loja, marketplaces e WhatsApp não são afetados, porque o painel só lê.
