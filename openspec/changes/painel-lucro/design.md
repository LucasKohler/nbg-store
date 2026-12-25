# Design

## Context

- O repositório tem o tema da loja e, na branch `feat/whatsapp`, um Worker da Cloudflare sem dependências, com testes em `node --test` sobre SQLite em memória. O painel segue o mesmo padrão, mas não importa nada dele: aquela branch ainda não está na `dev`.
- `npm test` roda `node --test` na raiz e encontra `painel/test/*.test.ts`. O Node executa TypeScript direto, então só vale sintaxe apagável (sem `enum`, sem parâmetro com modificador).
- Plano grátis da Cloudflare: 10 ms de processamento e 50 chamadas externas por execução. A conta aceita 5 crons e o WhatsApp usa 2.
- Aplicativo sob medida da Nuvemshop não recebe webhooks. A API usada é a `2026-11`, a mesma do WhatsApp.
- `openspec/changes/painel-lucro` prevalece sobre `docs/painel/contrato.md`.

## Decisions

**1. Peça = produto da Nuvemshop.** `pecas.id` é o `product_id`. O SKU existe em 785 de 2.999 variações, e o catálogo externo não tem as oversized. Shopee e TikTok Shop ganham uma tabela de vínculos quando entrarem.

**2. Tipo pelo nome e endereço, nesta ordem:** `over\s*-?size` no nome ou no endereço → `oversized`; `^camis\w*\s*-?\s*samurai\b` no nome → `samurai`; `^camis` no nome → `tradicional`; senão, sem tipo. A regra acertou os 338 itens de `referencias/precos.csv`. Série é o trecho depois do último ` - `; sem ele, vazia.

**3. Lucro gravado e recalculável.** A leitura grava fatos (valores, situação, taxa confirmada) e chama `recalcular`. Mudar custo ou taxa enfileira o recálculo dos pedidos pagos a partir da vigência, em páginas. `calcularPedido` é pura.

**4. Receita = `total` − soma de `fulfillment_orders[].shipping.consumer_cost.value`.** Assim cupom, promoção e desconto do meio de pagamento já saem, sem somar campos que a documentação não explica. O rateio entre itens é proporcional a `price × quantity`, e a sobra de centavos vai para as maiores frações.

**5. Taxa estimada sobre o total pago, com frete.** Taxa confirmada = soma de `transactions[].info.merchant_charges[].amount.value` das transações `paid`, `partially_refunded` ou `refunded`. Lista ausente ou vazia = não informada. Estorno = soma de `refunded_amount.value`. Imposto incide sobre a receita dos produtos, sem frete, até o contador dizer o contrário.

**6. Frete da loja = soma de `shipping.merchant_cost.value`.** Ausente fica vazio; retirada (`pickup`) vale zero. O valor digitado fica em coluna própria e só vale quando o da loja está ausente.

**7. Access verificado dentro do Worker.** A tela é recusada também se o Access for desligado por engano. Além da proteção da Cloudflare, o Worker confere o `Cf-Access-Jwt-Assertion` (RS256, chaves de `https://<time>/cdn-cgi/access/certs`, `aud`, `iss`, `exp`). Arquivos das telas passam pelo Worker (`run_worker_first: true`), senão sairiam sem conferência.

**8. Fila no banco com reserva.** O cron de 15 minutos reserva a tarefa mais atrasada com um `update` condicional que empurra `reservada_ate` em 15 minutos. Só quem reservou executa. Páginas de 50 pedidos, gravadas em poucos comandos com `json_each`, porque o plano grátis limita as consultas por execução; o cursor é `{desde, pagina, inicio}`. Ao terminar, o próximo `desde` é `inicio` menos 5 minutos, porque a API não documenta ordenação.

**9. Telas em JavaScript puro, sem etapa de build.** Módulos ES servidos de `painel/publico/`. Texto entra por `textContent`; gráfico é SVG criado por DOM.

**10. Token do Instagram só no segredo do Worker.** Desde 25/12/2026 a Meta só oferece a apps novos o "Unified login", com um token do sistema que não vence. Não há renovação nem cópia no banco; a tabela `conexoes` ficou sem uso.

### Banco (`painel/migrations/0001_inicial.sql`)

Dinheiro em centavos inteiros; percentuais em centésimos de 1%; datas em ISO 8601 UTC; `dia` e `vale_desde` em `AAAA-MM-DD` de São Paulo.

```sql
create table pecas (
  id text primary key, nome text not null, tipo text, tipo_manual integer not null default 0,
  serie text, link text, ajustado_por text, atualizado_em text not null
);
create table custos (
  id integer primary key, alvo text not null, valor integer not null,
  vale_desde text not null, criado_por text not null, criado_em text not null
); -- alvo: 'tipo:<tipo>', 'peca:<id>', 'embalagem', 'imposto'
create table taxas (
  id integer primary key, canal text not null, regra text not null,
  percentual integer not null, fixo integer not null default 0,
  vale_desde text not null, criado_por text not null, criado_em text not null
); -- regra: 'pix', 'boleto', 'debito', 'outro', 'cartao_1x' a 'cartao_24x'
create table pedidos (
  id text primary key, canal text not null, numero text not null,
  situacao text not null, -- 'pendente', 'pago', 'enviado', 'cancelado', 'devolvido'
  criado_em text not null, pago_em text, enviado_em text,
  receita integer not null, estornado integer default 0, -- nulo = estorno sem valor informado
  frete_cliente integer, frete_loja integer, -- nulo = a loja não informou
  frete_digitado integer,
  forma_pagamento text, parcelas integer,
  taxa_estimada integer, taxa_confirmada integer,
  embalagem integer, imposto integer, lucro integer,
  pendencias text not null default '[]', -- motivos: 'tipo','custo','embalagem','imposto','taxa','frete','frete_cliente','estorno'
  ajustado_por text, atualizado_em text not null,
  versao integer not null default 1 -- sobe a cada gravação: a conta feita sobre outra versão não entra
);
create index pedidos_pago on pedidos (pago_em, canal);
create table itens (
  pedido_id text not null references pedidos(id), linha integer not null,
  peca_id text not null references pecas(id), variacao text,
  quantidade integer not null, valor integer not null, -- total da linha após descontos
  custo integer, voltou integer not null default 0, -- unidades que voltaram para venda
  primary key (pedido_id, linha)
);
create index itens_peca on itens (peca_id);
create table posts (
  id text primary key, rede text not null, publicado_em text, titulo text,
  link text not null, lido_em text
); -- id: 'youtube:<id>', 'instagram:<id>', 'tiktok:<id>'
create table medidas (
  post_id text not null references posts(id), dia text not null,
  views integer, curtidas integer, comentarios integer, compartilhamentos integer,
  salvos integer, alcance integer, tempo_medio integer, -- na unidade informada pela rede
  digitado_por text,
  primary key (post_id, dia)
);
create table tarefas (
  fonte text primary key, cursor text, proxima_em text not null, reservada_ate text,
  falhas integer not null default 0, avisada integer not null default 0,
  ultimo_erro text, ultima_ok text
);
create table conexoes (fonte text primary key, dados text not null, expira_em text not null, avisada integer not null default 0);
```

A migração cadastra as taxas `pix` (0,99%) e `cartao_1x` (3,69% + R$ 0,35) desde 2026-01-01, com autor `inicial`. Elas são conferidas pelo Lucas antes do uso.

### Contratos entre as partes

```ts
type Centavos = number;
interface Contexto { config: Config; banco: Banco; buscar: typeof fetch; agora: () => Date }

interface PedidoCalculo {
  situacao: "pendente" | "pago" | "enviado" | "cancelado" | "devolvido";
  enviado: boolean;
  receita: Centavos; estornado: Centavos | null; freteCliente: Centavos | null;
  freteLoja: Centavos | null;            // null = desconhecido
  taxaConfirmada: Centavos | null;
  itens: { quantidade: number; custoUnitario: Centavos | null; temTipo: boolean; voltou: number }[];
}
interface Vigentes {
  embalagem: Centavos | null; imposto: number | null;
  taxa: { percentual: number; fixo: Centavos } | null;
}
interface Resultado {
  taxaEstimada: Centavos | null; embalagem: Centavos | null; imposto: Centavos | null;
  custos: (Centavos | null)[]; lucro: Centavos | null; pendencias: Pendencia[];
}
// calculo.ts
function calcularPedido(p: PedidoCalculo, v: Vigentes): Resultado;
// recalculo.ts
function recalcular(ctx: Contexto, pedidos: string[]): Promise<void>;
function enfileirarRecalculo(ctx: Contexto, desde: string): Sentenca; // para gravar junto com o que mudou
// cada arquivo de fontes/ e o recálculo
interface Tarefa {
  fonte: string; intervaloMin: number;
  configurada(ctx: Contexto): boolean;
  executar(ctx: Contexto, cursor: string | null): Promise<{ cursor: string | null; terminou: boolean }>;
}
// cada arquivo de rotas/
type Rota = (req: Request, ctx: Contexto, email: string) => Promise<Response | null>;
```

`terminou: false` deixa a tarefa pronta para o próximo ciclo. Erro lançado conta como falha e mantém o cursor.

| Método e caminho | Corpo ou filtro | Resposta |
|---|---|---|
| `GET /api/resumo` | — | `{ hoje, seteDias, mes, tarefas }`; período = `{ vendas, pedidos, lucro, margem, incompletos: { total, motivos } }` |
| `GET /api/pedidos` | `de`, `ate`, `situacao`, `pagina` | `{ pedidos, proxima }` |
| `GET /api/pedidos/:id` | — | pedido, itens e parcelas da conta |
| `GET /api/produtos` | `de`, `ate`, `tipo`, `serie` | `{ pecas, totais }` |
| `GET /api/ajustes` | — | custos, taxas (atuais e histórico) e peças sem tipo |
| `POST /api/ajustes/custos` | `{ alvo, valor, valeDesde }` | `201` |
| `POST /api/ajustes/taxas` | `{ regra, percentual, fixo, valeDesde }` | `201` |
| `POST /api/ajustes/pecas/:id` | `{ tipo }` | `200` |
| `POST /api/ajustes/pedidos/:id` | `{ freteLoja?, voltou?: { linha, peca, unidades } }` | `200` |
| `GET /api/conteudo` | `de`, `ate`, `rede` | `{ posts, serie }`; cada métrica com `total` e `ganho`, ou `null` |
| `POST /api/conteudo/tiktok` | `{ link, titulo?, publicadoEm?, views, curtidas, comentarios, compartilhamentos }` | `201` |

Erro de validação: `400` com `{ campo, mensagem }`. Dinheiro trafega em centavos.

## Risks / Trade-offs

- **Os 10 ms por execução podem não bastar.** Páginas de 50 e uma tarefa por ciclo. Se faltar, reduzir a página antes de pagar o plano de US$ 5.
- **`merchant_charges` pode vir vazio no Nuvem Pago.** A estimativa cobre; parcelado sem tabela fica incompleto, à vista.
- **A documentação da Nuvemshop não diz tudo:** tipos do pedido, máximo por página e se `price` já traz a promoção. A decisão 4 evita depender disso, e o aceite com 10 pedidos reais confirma.
- **Estorno e taxa:** não se sabe se o Nuvem Pago devolve a taxa. Sem valor confirmado, o painel mantém a taxa como custo.
- **Histórico anterior:** a primeira leitura busca desde `INICIO` (padrão: 90 dias). Custos com data passada completam esses pedidos.
- **Nomes de métricas do Instagram mudam.** O worker confere a documentação vigente; métrica recusada não derruba a leitura.

## Paralelismo

1. **Arquivos por módulo.** Base: `painel/src/{index,config,acesso,fila,banco,telegram,cifra,tipos}.ts`, migração, `wrangler.jsonc`, `publico/{index.html,estilo.css,app.js}` e os esqueletos abaixo. Motor: `calculo.ts`, `recalculo.ts`. Loja: `fontes/nuvemshop.ts`, `classificar.ts`. Conteúdo: `fontes/{youtube,instagram}.ts`, `rotas/conteudo.ts`, `publico/telas/conteudo.js`. Consulta: `rotas/consulta.ts`, `publico/telas/{hoje,pedidos,produtos}.js`. Ajustes: `rotas/ajustes.ts`, `publico/telas/ajustes.js`.
2. **Arquivos disputados, resolvidos na base.** `index.ts` já registra todas as rotas e tarefas, e a base cria esqueletos de `fontes/*.ts`, `rotas/*.ts` e `recalculo.ts` com as assinaturas acima (tarefa não configurada; rota que devolve `null`; recálculo sem efeito). `app.js` carrega `telas/<nome>.js` sob demanda e mostra "Tela ainda não disponível" se faltar. A migração traz todas as tabelas. `estilo.css` traz tabela, cartão, formulário e gráfico.
3. **Contratos.** Os tipos, o banco e a tabela da API acima estão fechados. Cada `telas/<nome>.js` exporta `montar(elemento, { buscarJson, dinheiro, data })`.
4. **Sequencial.** A onda 1 tem uma fatia só porque tudo usa seus contratos. Na fatia de dinheiro ou acesso, a tarefa de testes vem antes da implementação, no mesmo worktree. A onda 3 depende do motor para mostrar lucro. A onda 4 é a conferência final do conjunto.
