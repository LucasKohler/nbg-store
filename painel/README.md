# Painel da NBG

Lucro do site por pedido e por peça, e evolução dos posts no YouTube, no Instagram e no TikTok. Um Worker da Cloudflare com banco D1, no plano pago (US$ 5 por mês para a conta inteira), sem dependências. O painel **só lê** a loja e as redes.

- Regras e contratos: `painel-lucro/`, `painel-gastos/`, `painel-clientes/`, `painel-visitas/`, `painel-analytics/` e `painel-estatisticas-mcp/`, em `openspec/changes/`
- Testes: `npm test`, na raiz do repositório
- Ver com dados inventados: `node painel/previa.ts` e abrir http://localhost:8790 (`--vazio` abre sem dados)
- Checar os tipos: `npx -p typescript@5 tsc -p painel`

## Como funciona

A cada 15 minutos, o serviço roda por até 5 minutos as tarefas que estão na hora, da mais atrasada para a mais recente: pedidos (de hora em hora), produtos, YouTube e Instagram (uma vez por dia). A que falha espera a próxima vez. Fonte sem segredo fica como "não configurada". Depois de três falhas seguidas sai um aviso no Telegram.

O lucro fica gravado em cada pedido. Custo e taxa novos valem a partir da data escolhida e refazem só os pedidos pagos dali em diante.

O **lucro final** é o lucro dos pedidos menos anúncios e gastos fixos, e só aparece quando todos os meses do período têm gasto fixo cadastrado.

**Fechar o mês** guarda os números conferidos na tabela `fechamentos`. Dali em diante, o mês inteiro com todos os canais mostra o que foi guardado, com um aviso se a conta de hoje for outra. Reabrir não apaga o registro.

**Clientes, cupons e estados** aparecem em Vendas, só para o site. Para saber quem voltou a comprar, o painel troca o CPF (ou o e-mail) por um código calculado com `CIFRA_CHAVE` e guarda só o código, na tabela `compras`. Do endereço fica só a sigla do estado. A tarefa `nuvemshop-clientes` lê uma vez todos os pedidos da loja, inclusive os que não estão no painel, uma página por execução.

Trocar `CIFRA_CHAVE` muda todos os códigos. Depois da troca, esvazie `compras` e `contatos` e apague as linhas `nuvemshop-clientes` e `nuvemshop-telefones` de `tarefas`, para tudo ser lido de novo.

**Previsão**, na Visão geral, soma o faturamento e o líquido dos pedidos pagos que ainda não chegaram: os que faltam enviar e os que estão a caminho, de qualquer data. A entrega vem da Nuvemshop e, nos outros canais, da situação `entregue` na tabela importada. Enviado há mais de 30 dias sem essa marca conta como entregue. Na primeira leitura depois de publicar, o painel volta 45 dias na loja para trazer as entregas.

**Frete** tem tela própria, só com os pedidos do site: quanto custou o envio, quanto o cliente pagou e quanto a loja pagou (a diferença), por região, estado e mês. Na Visão geral e no Financeiro, "frete da loja" é só essa diferença. O lucro é o mesmo nos dois jeitos, porque o frete do cliente entra e sai.

**Conteúdo** mostra os posts publicados no período, com o último total informado pela rede; os outros ficam em "Todos os posts". As redes só informam o total de hoje, então o crescimento é a diferença entre duas leituras do painel e só existe a partir do dia em que a medição começou.

**Analytics** tem tela própria: visitas, origens, campanhas, páginas, buscas, aparelhos, lugares e horários, lidos do Google Analytics no momento em que a tela abre. Nada fica guardado. O valor das compras vem dos pedidos do painel, porque o que o Google guarda está errado nas compras antigas e vazio em muitas outras: a ligação é pelo código do pedido ou, sem ele, pelo horário mais próximo. O tema não envia o evento de ver a peça, e quem usa bloqueador não aparece.

**Tamanhos por tipo** ficam em Produtos. O tamanho sai do texto da variação: o site separa com barra, e a Shopee, com vírgula.

**Posts e peças** são ligados à mão, na página do post. O painel sugere pelo título e compara as vendas dessas peças nos 7 dias antes com os 7 a partir da publicação. As fotos vêm da leitura diária dos produtos; a página só aceita imagens de `mitiendanube.com`.

## Agentes (MCP)

Os agentes leem os números do painel por um servidor MCP, só de leitura, com as mesmas contas das telas:

| Endereço | O que entrega |
|---|---|
| `/mcp` | Vendas, pedidos, peças, frete, conteúdo, gastos e Analytics. Nada de cliente |
| `/mcp/atendimento` | O mesmo, mais `cliente_buscar` e `cliente_pedido`, para resolver problemas nos chats |

O login é outro aplicativo do Cloudflare Access, só para `<painel>/mcp`, com **Managed OAuth** ligado: o agente abre o navegador, a pessoa entra com o e-mail autorizado, e o acesso vale por duas semanas. Esse login não abre as telas nem grava nada. Sem `ACCESS_AUD_MCP`, o MCP recusa todo mundo.

Para conectar o Claude Code: `claude mcp add --transport http nbg-painel <painel>/mcp` e depois `/mcp` para entrar. Ligue o endereço de atendimento só no agente que conversa com clientes.

A consulta de cliente lê a loja na hora e não guarda nada. CPF, cartão e anotações internas não saem. O registro leva a hora, o e-mail de quem entrou e o número dos pedidos. A Nuvemshop não procura por telefone: a tarefa `nuvemshop-telefones` guarda só o código do telefone de cada pedido, calculado com `CIFRA_CHAVE`, na tabela `contatos`. Um pedido novo pode levar uma hora para ser achado pelo telefone. Só há pedidos do site.

## Publicar uma versão com migração nova

Aplique a migração antes de publicar: `npx wrangler d1 migrations apply nbg-painel --remote` e depois `npx wrangler deploy`.

## Publicar pela primeira vez

Rode os comandos dentro de `painel/`.

1. O banco `nbg-painel` já existe, e o `database_id` está no `wrangler.jsonc`. Em outra conta, crie um com `npx wrangler d1 create nbg-painel` e troque o id.
2. `npx wrangler d1 migrations apply nbg-painel --remote`
3. `npx wrangler deploy`. Até o passo 5, o painel recusa todo mundo com "Acesso negado", de propósito.
4. Cadastre cada segredo com `npx wrangler secret put NOME`:

| Segredo | De onde vem |
|---|---|
| `NUVEMSHOP_TOKEN` | Aplicativo sob medida da loja, só com leitura de pedidos e de produtos |
| `YOUTUBE_CHAVE` | Google Cloud, chave restrita à YouTube Data API v3 |
| `INSTAGRAM_TOKEN` | App da Meta com o "Unified login" e a permissão `instagram_manage_insights`, em Generate access tokens. Autorize só a conta da loja. Não vence |
| `META_ANUNCIOS_TOKEN` | O mesmo app da Meta, com um usuário do sistema que só vê o desempenho da conta de anúncios de `META_ANUNCIOS_CONTA`, e só a permissão `ads_read`. Sem ele, o gasto da Meta continua digitado |
| `ANALYTICS_CONTA` | Google Cloud, com a Google Analytics Data API ativa: o arquivo JSON inteiro da chave de uma conta de serviço sem papel no projeto. No Analytics, dê a ela só a função Leitor na propriedade de `ANALYTICS_PROPRIEDADE` |
| `CIFRA_CHAVE` | 32 bytes aleatórios, por exemplo `openssl rand -base64 32`. Gera o código dos clientes |
| `TELEGRAM_BOT_TOKEN` | Bot que manda os avisos |

5. No Cloudflare Zero Trust, crie um aplicativo Access para o endereço do painel, só com os e-mails autorizados. Ligue também um modo de entrada, como o código por e-mail (One-time PIN). Preencha `ACCESS_TIME` (`nome.cloudflareaccess.com`) no `wrangler.jsonc`, publique e só depois grave `ACCESS_AUD` (o "Application Audience") com `npx wrangler secret put ACCESS_AUD`. Se uma versão antiga, com `ACCESS_AUD` em `vars`, for publicada, ela apaga o valor: publique a atual e grave de novo. Ele não é segredo, mas a checagem do repositório o confunde com uma chave. Para os agentes, crie um segundo aplicativo, só para `<endereço>/mcp`, com Managed OAuth, e grave o público dele em `ACCESS_AUD_MCP` do mesmo jeito.
6. Preencha também `YOUTUBE_CANAL` (começa com `UC`), `TELEGRAM_CHAT_ID` e, se quiser, `INICIO` (`AAAA-MM-DD`; sem ele, a primeira leitura busca 90 dias). Publique de novo.
7. Em Ajustes, cadastre os custos, a embalagem e o imposto com data anterior aos pedidos, e confira as taxas.

**Antes de confiar nos números:** compare 10 pedidos com a conta feita à mão, incluindo um com cupom, um parcelado e um com estorno.

## Limites conhecidos

- A documentação da Nuvemshop não garante que o Nuvem Pago informe a taxa cobrada. Sem ela, vale a tabela de Ajustes, e o pedido mostra "estimada".
- O imposto incide sobre o valor das peças, sem o frete. Confirmar com o contador.
- A Nuvemshop não diz se um estorno parcial foi da peça ou do frete. O painel trata como da peça.
- Se a loja não informar o frete pago pelo cliente, ou o valor de um estorno, o pedido fica incompleto e fora das vendas, porque não dá para separar o que foi das peças.
- Gastos fixos e anúncios são digitados em **Financeiro > Gastos e anúncios**. Só o gasto da conta de `META_ANUNCIOS_CONTA` é lido sozinho; no mês em que ela gastou, o digitado como Meta não soma. O que foi gasto por outra conta entra como "Outra".
- Cada gasto entra na proporção dos dias do período, e não na data em que foi pago.

## Importar o que não tem leitura automática

Shopee, TikTok Shop e vídeos do TikTok entram pela tela **Importar** (`/#importar`), à mão ou por uma IA que usa o navegador de quem já está logado no painel. Não há chave própria nem rota pública.

Roteiro para a IA:

1. Prefira o relatório oficial da Central do Vendedor à leitura página por página. Baixar um arquivo precisa do ok da pessoa. Se aparecer captcha ou pedido de senha, pare e chame a pessoa.
2. Guarde o relatório fora deste repositório, que é público. Apague do que vai enviar nome, endereço, telefone e documento de clientes.
3. Abra `/#importar?envio=pedidos+shopee` (ou `repasses+shopee`, `pedidos+tiktok_shop`, `repasses+tiktok_shop`, `videos+tiktok`). As colunas e as regras estão na própria tela.
4. Monte a tabela com o cabeçalho pedido, em CSV com ponto e vírgula, cole em **Tabela** e clique em **Enviar**. O que a página não informa fica vazio, nunca zero.
5. Confira a contagem de gravados com o relatório. Repasse de pedido que ainda não entrou aparece na lista: envie antes a tabela de pedidos.

Enviar de novo atualiza, sem duplicar. A tela divide a tabela em lotes; se um falhar, os anteriores ficam gravados, e basta corrigir e enviar tudo outra vez.
