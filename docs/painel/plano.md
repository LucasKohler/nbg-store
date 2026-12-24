# Painel da NBG Store: plano

Escrito em 23/12/2026 e revisto em 24/12/2026. Contrato técnico em [contrato.md](contrato.md). O WhatsApp tem [plano próprio](../whatsapp/plano.md) e segue em outra sessão.

## Resumo

- **O que é:** um painel privado com o lucro real por pedido, produto e canal, o resultado dos posts e o fechamento do mês.
- **Como:** um serviço próprio na Cloudflare, ao lado do WhatsApp. **Custo fixo: R$ 0.**
- **Ordem:** site e coleta de conteúdo → Shopee por planilha → fechamento → anúncios e TikTok Shop.
- **Primeira entrega:** proposta `painel-lucro`, em `openspec/changes/painel-lucro/`.
- **Maior risco:** o TikTok Shop só abre a API a vendedor brasileiro que tenha gerente de conta na plataforma. O plano conta com importação de planilha.
- **O que trava o começo:** o custo real de cada tipo de peça. Sem ele, o painel mostra faturamento, não lucro.

## O que muda em relação ao plano do Grok

| Grok | Verificado | Decisão |
|---|---|---|
| Usar webhooks da Nuvemshop | O aplicativo sob medida **não recebe webhooks**. O do Portal de Parceiros recebe, mas exige lista de IPs e recusa a Cloudflare | Consultar a loja de tempos em tempos, como o WhatsApp já faz |
| Compartilhar a base de eventos com o WhatsApp | São dados e riscos diferentes: um fala com clientes, o outro guarda finanças | Mesma conta e mesmo grupo do Telegram; **banco, serviço e token separados** |
| Alerta de 48 h no painel | Já está escrito no serviço de WhatsApp, para pedidos do site, e falta publicar | Não repetir. O painel alerta o **prazo de postagem da Shopee**, que ninguém cobre hoje |
| Plugar Shopee e TikTok Shop por API | Shopee: precisa de CNPJ, e a conta ainda está em um CPF. TikTok Shop: provavelmente fechado | As duas por planilha. A Shopee passa para a API depois da migração |
| Eliminar o app pago e a planilha | Correto. O app parte de US$ 13 por mês e só lê a Nuvemshop | Construir. Usar o teste grátis do app uma vez, para conferir nossas contas |

O alerta da Shopee tem peso: a conta está com 10 pontos de penalidade por atraso e não envio, e congela com 15.

## O que dá para conectar

| Fonte | O que traz | Acesso | Situação |
|---|---|---|---|
| **Nuvemshop** | Pedidos, descontos, frete cobrado e frete pago, produtos | Aplicativo sob medida, só leitura | ✅ Viável |
| **Nuvem Pago** | Taxa de cada venda | A API tem campo para a taxa, mas não diz se a Nuvemshop o preenche | ⚠️ Testar. Se vier vazio, calcular pela tabela e conferir com o extrato |
| **Shopee** | Pedidos, comissão, taxas e valor líquido por pedido | App "Seller In-House System", liberado em cerca de 48 h | ⏳ Planilha por enquanto. A API espera a conta passar para o CNPJ; fonte de terceiros cita ao menos 1 pedido em 30 dias |
| **TikTok Shop** | Pedidos e repasses | Fora de seis países da Ásia, só com gerente de conta ou convite | ❌ Planejar sem API |
| **YouTube** | Views, curtidas e comentários | Chave de API simples, grátis | ✅ Viável |
| **Instagram** | Views, alcance, salvamentos, compartilhamentos, tempo assistido | Conta profissional própria, sem análise da Meta | ✅ Viável |
| **TikTok (vídeos)** | Views, curtidas, comentários, compartilhamentos | A análise recusa app de uso interno; o modo de testes aceita a conta própria | ⚠️ Testar. Se não der, digitar os números uma vez por semana |
| **Meta Ads** | Gasto e vendas atribuídas | Nível inicial automático para conta própria | ✅ Viável |
| **Google Ads** | Gasto | Pedido de acesso, com análise automática na maioria dos casos | ✅ Viável |

## O que o painel mostra

1. **Hoje:** vendas, lucro e margem do dia, 7 dias e mês, por canal; pedidos com prazo vencendo; conexões com problema.
2. **Pedidos:** cada pedido aberto em linhas, da venda até o lucro. Cada valor diz se é **estimado** ou **confirmado** pelo canal.
3. **Produtos:** a mesma peça nos três canais, com preço, unidades, lucro e margem. Filtro por tipo e por série.
4. **Conteúdo:** posts das três redes juntos, com views e engajamento, ligados à peça ou série que mostram.
5. **Fechamento:** resultado do mês, gastos fixos, anúncios, valores a receber e a base do seu percentual.
6. **Ajustes:** custos, taxas, gastos fixos, importação de planilha e conexões.

O painel **só lê** os canais. Mudar preço, estoque ou anúncio continua em cada plataforma.

### A conta do lucro

```
produtos vendidos, já com descontos da loja
+ frete pago pelo cliente
− taxas (Nuvem Pago, comissão, taxa fixa, afiliado)
− custo das peças e da embalagem
− frete pago pela loja
− imposto
= lucro do pedido

soma dos pedidos − anúncios − gastos fixos = resultado do mês
```

Anúncio e gasto fixo entram só no mês e no canal. Dividi-los por pedido daria um número com cara de exato que não é.

**Exemplo com os números que temos.** Custos do seu diagnóstico, ainda estimados: tradicional R$ 35, embalagem R$ 7,50, imposto 4%.

| | Preço | Taxas | Lucro |
|---|---|---|---|
| Tradicional na Shopee | R$ 99,90 | R$ 29,99 | **R$ 23,41** |
| Kit de 2 na Shopee | R$ 189,90 | R$ 46,59 | **R$ 58,21** |
| Tradicional no TikTok Shop, ao mesmo preço | R$ 99,90 | R$ 17,98 | **R$ 35,42** |

O kit lucra 24% mais que duas avulsas (R$ 46,82), porque paga a taxa fixa e a embalagem uma vez só. O TikTok Shop conta com o programa de frete grátis e sem afiliado; com afiliado a 10%, o lucro cai para R$ 25,43.

### Conteúdo e vendas

Nenhuma rede informa qual post gerou qual venda na sua loja. O painel mostra três sinais, do mais forte ao mais fraco:

1. **Cupom** por criador ou campanha, que vem no pedido.
2. **Link com UTM**, lido pelo GA4. Depende de um teste na propriedade da loja.
3. **Coincidência:** vendas da peça nos 7 dias antes e depois do post. É indício, não prova, e aparece com esse nome.

## Ferramentas e custo

| Peça | Escolha | Limite grátis | Uso esperado |
|---|---|---|---|
| Serviço e telas | Cloudflare Workers | 100 mil acessos por dia | Menos de 1% |
| Banco | Cloudflare D1 | 5 GB na conta, 500 MB por banco, 100 mil gravações por dia | Menos de 2% |
| Login | Cloudflare Access, por e-mail | 50 pessoas | 2 ou 3 |
| Avisos | Bot do Telegram do WhatsApp | Grátis | Poucos por dia |
| Gráficos | Desenhados pelo próprio painel, em SVG | Sem biblioteca | — |

O uso esperado supõe 150 pedidos por mês e 300 posts acompanhados.

**Quando deixaria de ser grátis:** cada execução tem 10 ms de processamento. Por isso o serviço lê uma fonte por vez, em páginas pequenas. Se ainda assim faltar, o plano pago custa **a partir de US$ 5 por mês**, para a conta inteira.

**O que descartei:**

| Opção | Motivo |
|---|---|
| App "Lucro e margem" da Nuvemshop, a partir de US$ 13 por mês | Não lê Shopee, TikTok Shop nem conteúdo |
| UpSeller | Plano grátis com 600 pedidos e 2 lojas. Não cobre conteúdo, e a API é só nos planos caros. **Fica como plano B** para Shopee e TikTok Shop, se o plano grátis incluir o relatório de lucro |
| Planilha com Looker Studio | Grátis, mas a conta de lucro ficaria em fórmulas sem teste |
| Supabase | Pausa após uma semana sem uso e seria uma segunda plataforma para cuidar |
| Metabase ou Grafana em servidor próprio | Exige servidor pago e manutenção |

## Etapas

Cada etapa entrega algo usável, e a seguinte só começa se a anterior estiver certa.

### 0. Preparação, sem código

O checklist abaixo e uma **leitura de teste** com 5 pedidos reais do site. Ela responde três dúvidas: se a taxa do Nuvem Pago vem na API, se o frete pago pela loja vem preenchido e como aparece um pedido de fora do site.

### 1. Lucro do site e coleta de conteúdo (proposta `painel-lucro`)

- **Lucro:** pedidos da Nuvemshop, custos, taxas e as telas Hoje, Pedidos, Produtos e Ajustes.
- **Conteúdo:** leitura diária de YouTube e Instagram, e digitação do TikTok. Começa cedo porque as redes informam só o total acumulado: **o crescimento de um dia não salvo se perde.**

**Pronto quando:** 10 pedidos conferidos à mão batem no centavo, e o total do mês bate com o painel da Nuvemshop. As views batem com os aplicativos.

### 2. Shopee

- **Agora, pela tela Importar:** pedidos e repasses copiados da Central do Vendedor, à mão ou por uma IA no navegador, sem dados de clientes. Proposta em `openspec/changes/painel-importacao/`.
- **Depois da migração para o CNPJ:** a API assume, com aviso no Telegram de prazo de postagem perto de vencer. Uma planilha não serve para esse aviso, porque chega tarde.

**Migração da conta:** quem é titular da conta hoje precisa constar como administrador da empresa, conforme o suporte confirmou em 24/12/2026. Ficou para depois.

**Pronto quando:** o líquido de 10 pedidos bate com a Central do Vendedor.

### 3. Fechamento do mês

Gastos fixos, valores a receber, fechamento congelado e base do percentual. Depois de fechado, o mês não muda: um estorno tardio entra como ajuste no mês seguinte.

**Pronto quando:** você e o dono concordam com o fechamento de um mês real.

### 4. Anúncios e TikTok Shop

- **Anúncios:** Meta e Google Ads, quando houver campanha. Até lá, o gasto pode ser digitado.
- **TikTok Shop:** pela mesma tela Importar, quando a loja estiver vendendo. Antes, uma tentativa de cadastro na API. O erro `36010071` confirma que está fechada.

## O que já está pronto

- **Lista de peças do site:** vem da própria Nuvemshop, com as oversized. O tipo sai do nome e do endereço do produto; a regra acertou os 338 itens da lista de preços.
- **Peças ligadas entre canais, para a etapa da Shopee.** O catálogo em `~/projects/nbg-marketplaces` liga 202 peças e 2.999 variações ao código da Nuvemshop e ao SKU usado na Shopee. Essa lista entra na etapa 2.
- **Falta ligar as oversized:** são 136 na lista de preços e nenhuma está no catálogo.
- **SKU quase não existe na loja:** só 785 das 2.999 variações têm. Por isso a ligação usa o código da variação.

O custo é cadastrado **por tipo de peça** (Tradicional, Oversized, Samurai, kit), com exceção por peça quando precisar. São poucos valores para o dono preencher, em vez de centenas.

## Checklist

### Dono da loja

- [ ] Custo de cada tipo de peça: malha, costura, estampa e etiqueta. Se variar por tamanho, informar.
- [ ] Custo da embalagem por pedido.
- [x] Regime de imposto: Simples Nacional desde 01/01/2026, conforme a base pública do CNPJ.
- [ ] Alíquota efetiva atual do Simples, com o contador, e se o frete cobrado do cliente entra na base.
- [ ] Gastos fixos do mês: plano da Nuvemshop, aplicativos, chip, contador.
- [ ] Migrar a conta da Shopee do CPF para o CNPJ. Sem prazo definido.

### Lucas

- [ ] Nuvemshop: criar **outro** aplicativo sob medida, só com **Ler** em Pedidos, Produtos, Envio – ordens de entrega e Pagamentos. O token aparece uma vez e vai direto para o cofre da Cloudflare.
- [ ] Nuvem Pago: anotar as taxas do painel, inclusive a do parcelamento sem juros, que não é pública, e o prazo de recebimento.
- [ ] Shopee, depois da migração: cadastrar em [open.shopee.com](https://open.shopee.com) como vendedor com empresa registrada e criar o app **Seller In-House System**.
- [ ] TikTok Shop: ver na Central do Vendedor se há gerente de conta e se os repasses podem ser exportados.
- [ ] Google Cloud: criar uma chave de API restrita ao YouTube.
- [ ] Instagram: confirmar que a conta é profissional.
- [ ] Cloudflare: ligar o Access para os e-mails de quem vai usar.

### Os dois juntos

- [ ] Combinar **por escrito** a fórmula do lucro e a linha de base antes do primeiro fechamento. Você calcula o número que define o seu pagamento, então a regra precisa ser do dono também. O painel guarda quem mudou cada custo e quando.

## Manutenção

| O quê | Prazo | Quem cuida |
|---|---|---|
| Acesso da Shopee | Renovar a cada 4 h | Automático |
| Acesso do Instagram | 60 dias | Automático |
| Chave da Shopee | 180 dias | Você, com aviso 15 dias antes |
| Autorização da loja na Shopee | Até 365 dias | Dono, com aviso 15 dias antes |
| Tabelas de comissão | Quando o canal mudar | Você. O painel avisa se o confirmado divergir do estimado |
| Cópia dos dados | No fechamento do mês | Botão "Exportar tudo". O banco grátis só volta 7 dias |

## Privacidade e segurança

- O painel **não guarda** nome, telefone, endereço nem CPF de cliente.
- Só leitura em todos os canais. Se um token vazar, ninguém altera a loja.
- Segredos ficam no cofre da Cloudflare, nunca no Git nem no chat.
- Entrada só por e-mail autorizado.

## Fora do plano

Nota fiscal, estoque, contas a pagar, emissão de etiqueta, edição de preço nos canais e qualquer mensagem a cliente. Se nota e estoque virarem problema, vale um ERP pronto.

## O que ainda não foi confirmado

1. Se a API da Nuvemshop traz a taxa do Nuvem Pago preenchida.
2. Se a leitura de vídeos do TikTok funciona no modo de testes.
3. O requisito mínimo de pedidos da Shopee no Brasil: a página oficial não abriu, e a informação é de terceiros.
4. As taxas do TikTok Shop, que vêm de blogs. As taxas fixas da Shopee vêm da página oficial; os percentuais, de terceiros, e batem com o cálculo já usado nos kits.
5. Se o GA4 da loja permite ligar o número do pedido à campanha.
6. Se o limite de chamadas do nível inicial da Meta basta. A Meta aceita esse nível para a própria conta, mas o descreve como voltado a desenvolvimento.
7. Se o plano grátis do UpSeller inclui o relatório de lucro por pedido.

## Fontes

- **Nuvemshop:** [aplicativos sob medida](https://nuvemshop.dev/custom-apps/getting-started), [lista de IPs](https://nuvemshop.dev/api/guides/ip-allowlist), [pedidos](https://nuvemshop.dev/api/resources/2026-11/order), [transações](https://nuvemshop.dev/api/resources/2026-11/transaction), [envio](https://nuvemshop.dev/api/resources/2026-11/fulfillment-order), [planos e taxas](https://www.nuvemshop.com.br/planos-e-precos)
- **Shopee:** [guia da Open Platform](https://seller.shopee.com.br/edu/article/27314/Guia-Pratico-de-Integracao-Open-Plataform), [comissão](https://seller.shopee.com.br/edu/article/26839/Comissao-para-vendedores-CNPJ-e-CPF-em-2026), [requisitos, por terceiros](https://hunterhub.com.br/blog/conectar-claude-chatgpt-shopee/), [percentuais, por terceiros](https://socalculadora.com.br/blog/taxas-shopee-2026)
- **TikTok Shop:** [quem pode ser desenvolvedor](https://partner.tiktokshop.com/docv2/page/seller-developer-onboarding-onepager), [financeiro](https://partner.tiktokshop.com/docv2/page/finance-api-overview), [taxas, por terceiros](https://yav.com.br/blog/quanto-custa-vender-tiktok-shop/)
- **Conteúdo:** [análise de apps do TikTok](https://developers.tiktok.com/doc/app-review-guidelines), [modo de testes](https://developers.tiktok.com/doc/add-a-sandbox), [Instagram](https://developers.facebook.com/docs/instagram-platform/overview), [métricas de posts](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights), [cota do YouTube](https://developers.google.com/youtube/v3/determine_quota_cost)
- **Anúncios:** [Meta](https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization), [Google Ads](https://developers.google.com/google-ads/api/docs/api-policy/access-levels)
- **Hospedagem:** [limites](https://developers.cloudflare.com/workers/platform/limits/) e [preços](https://developers.cloudflare.com/workers/platform/pricing/) dos Workers, [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/), [Supabase](https://supabase.com/pricing)
- **Alternativas:** [Lucro e margem](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/ganancia-real), [UpSeller](https://upseller.com/pt/pricing/)
