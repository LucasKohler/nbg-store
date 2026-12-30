# painel-clientes

Orquestrador: Claude (pedido direto do Lucas) · Revisor: agy (pedido direto do Lucas)
Trilha: Completa
Dependências novas: nenhuma
Migração: `painel/migrations/0004_clientes.sql` cria a tabela `compras` e três colunas em `pedidos` (`uf`, `cupom`, `desconto_cupom`). `painel/migrations/0005_posts_pecas.sql` cria a tabela `posts_pecas` e a coluna `foto` em `pecas`. Nada é apagado nem alterado.

## Why

O painel mostra quanto a loja vendeu e lucrou, mas não diz de onde vêm as vendas: qual cupom dá lucro, para quais estados a loja vende e se o cliente é novo ou voltou. As peças aparecem sem foto, e não há como ver se um post ajudou a vender a peça que mostrou.

## What Changes

- **Vendas** ganha três cartões, só com pedidos do site: cupons, estados e clientes novos ou que voltaram, cada um com pedidos, vendas e lucro.
- **Produtos** e a página da peça mostram a foto da loja.
- A página do **post** permite escolher as peças que ele mostrou, com sugestões pelo título. Ela mostra as vendas dessas peças antes e depois do post. A página da **peça** lista os posts ligados.

**Regras que o Lucas aprova aqui:**
1. Para saber se o cliente voltou, o painel transforma o CPF (ou o e-mail, se não houver CPF) num código embaralhado com a senha interna. Só o código é guardado. Nome, CPF, e-mail, telefone e endereço continuam fora do banco, e nenhuma tela mostra o código.
2. Do endereço, só a sigla do estado é guardada.
3. Cliente novo é quem fez a primeira compra paga no site. O painel lê uma vez todos os pedidos antigos da loja, só para saber quem já tinha comprado. Eles não entram nas vendas nem no lucro.
4. Um post só é ligado a uma peça quando alguém confirma. O painel sugere, mas não decide.
5. "Antes e depois do post" compara 7 dias com 7 dias. A tela avisa que isso não prova que a venda veio do post.

**Telas:** usam os cartões, as tabelas e as barras que já existem no painel, no lugar dos avisos "Ainda sem dado" das telas Vendas, Produtos e peça.

**Fora de escopo:** estoque e tamanho em falta (nas páginas consultadas, a loja não controla quantidade, e o valor vem vazio); lista ou busca de clientes; cupons e estados da Shopee e do TikTok Shop; Google Analytics; retenção e origem das views; ligação automática entre post e peça; qualquer escrita na loja ou nas redes.

## Capabilities

### New Capabilities
- `painel-clientes`: cupons, estados e clientes novos ou que voltaram.
- `painel-pecas-posts`: foto das peças e ligação entre post e peça.

### Modified Capabilities
Nenhuma. A regra de não gravar dado pessoal, de `painel-acesso`, continua valendo.

## Impact

- **Fatias:** (1) cupons, estados e clientes; (2) fotos e posts ligados a peças. Um PR para a `dev` por fatia, em sequência. Cada uma é útil sozinha.
- **Dependência da fatia 2:** a parte dos posts só tem o que mostrar depois de ligar o YouTube e o Instagram, ou de enviar vídeos do TikTok. Hoje o painel tem zero posts. As fotos funcionam logo.
- **CI, validador e permissões:** não mudam. A página passa a aceitar imagens do endereço de fotos da Nuvemshop.
- **Risco:** o código embaralhado ainda é um dado ligado a uma pessoa, embora não permita ler o CPF sem a senha interna. Ele nunca sai do servidor.
- **Como desfazer:** `git revert` e nova publicação. As colunas novas ficam sem uso. Para apagar os códigos, basta esvaziar `compras`, com o ok do Lucas.
- **Na publicação, com o ok do Lucas:** aplicar a migração e reler os pedidos desde 01/01/2026, para preencher cupom e estado nos que já estão no painel. Essa releitura só começa depois que a atual terminar.
