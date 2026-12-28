# painel-estatisticas-mcp

Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
Trilha: Completa
Dependências novas: nenhuma
Migração: `painel/migrations/0008_contatos.sql` cria a tabela `contatos`, e `painel/migrations/0009_fontes_extras.sql` cria `carrinhos` e `medidas_conta`. Nada é apagado nem alterado.

## Why

O painel já guarda pedidos, peças, clientes e posts, mas mostra pouco do que dá para concluir com eles: quanto tempo o cliente leva para voltar, quais peças saem juntas, quais sustentam a loja. Faltam também dados que as fontes já ligadas oferecem, como carrinhos abandonados e seguidores. E os agentes do Lucas só chegam a esses números abrindo o navegador.

## What Changes

1. **Servidor MCP** em `/mcp`, no mesmo Worker: os agentes consultam o painel por ferramentas, com as mesmas contas das telas. Em `/mcp/atendimento`, há também a **consulta de cliente**, para resolver problemas nos chats: acha o pedido pelo número, nome, e-mail ou telefone e mostra contato, endereço de entrega, peças, pagamento, envio e rastreio.
2. **Tela Estatísticas**, com o que já está no banco: valor típico do pedido, recompra, peças compradas juntas, peças que sustentam a loja, prazo de envio, cancelamentos e devoluções.
3. **Dados novos das fontes já ligadas:** carrinhos abandonados, seguidores e público do Instagram, inscritos do YouTube, e melhor dia, horário e formato de post.
4. **Fontes que dependem de acesso novo:** buscas do Google (Search Console) e gasto dos anúncios da Meta, lidos sozinhos.

**Regras que o Lucas aprova aqui:**
1. O MCP só lê. Nenhuma ferramenta muda custo, gasto, pedido, loja ou rede.
2. O agente entra com o login do Lucas na Cloudflare, no navegador, e não com uma chave guardada. O acesso vale só para os endereços do MCP: não abre as telas nem as rotas que gravam.
3. Dado de cliente só sai em `/mcp/atendimento`, ligado apenas nos agentes que atendem. Os outros agentes veem lucro, custos e pedidos, sem nada que identifique a pessoa.
4. A consulta lê a loja na hora, um cliente por vez. O painel não guarda nome, contato nem endereço, e não há lista de clientes para baixar. CPF e dados de cartão nunca aparecem.
5. O que o agente lê vai para o provedor do modelo que ele usa, inclusive o contato e o endereço do cliente consultado.
6. Do carrinho abandonado ficam só valor, peças, datas e se virou compra. Contato e link do carrinho não são guardados.
7. Estatística com poucos casos mostra a quantidade, e abaixo do mínimo aparece "poucos dados".

**Fora de escopo:** consulta livre ao banco; escrita pelos agentes (trocar, cancelar, reembolsar ou responder ao cliente); contato de clientes da Shopee e do TikTok Shop, que o painel não tem; estoque (a loja não controla quantidade); TikTok, TikTok Shop e Shopee automáticos (continuam pela tela Importar); mandar mensagem a quem abandonou o carrinho (é do WhatsApp, em outra sessão).

## Capabilities

### New Capabilities
- `painel-mcp`: consulta do painel por agentes, só leitura.
- `painel-estatisticas`: estatísticas de clientes, peças e pedidos.
- `painel-fontes-extras`: carrinhos, contas das redes, buscas do Google e gasto da Meta.

### Modified Capabilities
Nenhuma.

## Impact

- **Fatias:** (1) MCP com a consulta de cliente; (2) Estatísticas; (3) carrinhos e redes; (4) Google e Meta. Um PR para a `dev` por fatia. Cada uma é útil sozinha, e cada dado novo entra também no MCP.
- **Do Lucas:** na fatia 1, ok para criar um aplicativo Access para `/mcp` e entrar uma vez em cada agente. Na 4, dar acesso de leitura no Search Console e nos anúncios da Meta.
- **Custo:** nenhum serviço novo. Cabe no plano já pago da Cloudflare.
- **Risco:** o MCP é uma entrada nova para dados financeiros e de clientes. Sem um login válido para `/mcp`, responde "Acesso negado", inclusive antes de o Access ser configurado.
- **Como desfazer:** `git revert`, nova publicação e apagar o aplicativo Access. As tabelas novas ficam sem uso.
