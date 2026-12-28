# painel-lucro

Referências: `design.md` (contratos, banco, API) e `specs/`. Não importar nada de `whatsapp/`. Nenhuma dependência nova. Testes sem rede e com relógio fixo, usando `painel/test/apoio.ts`.

## Onda 1

- [x] 1.1 [claude] Contratos e testes da base, antes do código: tipos, migração, apoio (SQLite em memória, rede falsa, relógio, chaves RS256 de teste) e um teste por cenário de `painel-acesso`. Os testes devem falhar por falta de implementação. ALVOS: `painel/src/tipos.ts`, `painel/migrations/0001_inicial.sql`, `painel/test/apoio.ts`, `painel/test/acesso.test.ts`, `painel/test/fila.test.ts`, `painel/test/segredos.test.ts`. VALIDADOR: `npm test`. REF: `design.md` (Banco e Contratos), `specs/painel-acesso/spec.md`. DEPENDE DE: nada
- [x] 1.2 [claude] Base do serviço, sem alterar os testes de 1.1: Access, origem das gravações, fila com reserva, aviso no Telegram, cifra, esqueletos das fontes e rotas, casca das telas com menu e estilo, e README com publicação e segredos. ALVOS: `painel/src/index.ts`, `painel/src/config.ts`, `painel/src/acesso.ts`, `painel/src/fila.ts`, `painel/src/banco.ts`, `painel/src/telegram.ts`, `painel/src/cifra.ts`, `painel/src/recalculo.ts`, `painel/src/fontes/`, `painel/src/rotas/`, `painel/publico/index.html`, `painel/publico/estilo.css`, `painel/publico/app.js`, `painel/wrangler.jsonc`, `painel/package.json`, `painel/tsconfig.json`, `painel/README.md`. VALIDADOR: `npm test`. REF: `design.md` (decisões 7 a 10 e Paralelismo), `design/DESIGN.md`. DEPENDE DE: 1.1

## Onda 2

- [x] 2.1 [claude] Testes do motor de lucro, um por cenário de `painel-lucro`, com os valores exatos do spec, incluindo recálculo por vigência e em páginas. ALVOS: `painel/test/calculo.test.ts`, `painel/test/recalculo.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-lucro/spec.md`, `design.md` (decisões 3, 5 e 6). DEPENDE DE: 1.2
- [x] 2.2 [claude] Motor de lucro e recálculo, sem alterar os testes de 2.1. ALVOS: `painel/src/calculo.ts`, `painel/src/recalculo.ts`. VALIDADOR: `npm test`. TESTES: os de 2.1. DEPENDE DE: 2.1
- [x] 2.3 [claude] Testes da leitura da loja, um por cenário de `painel-leitura-loja`, com respostas falsas nos formatos do design (`total` em texto, `consumer_cost.value` em número, `variant_id` em texto ou número). ALVOS: `painel/test/nuvemshop.test.ts`, `painel/test/classificar.test.ts`, `painel/test/dados/precos.json`. VALIDADOR: `npm test`. REF: `specs/painel-leitura-loja/spec.md`, `design.md` (decisões 1, 2, 4, 5, 6 e 8); `precos.json` traz tipo, nome e link dos 338 itens de `referencias/precos.csv`, nesta pasta do change. DEPENDE DE: 1.2
- [x] 2.4 [claude] Leitura de pedidos e produtos da Nuvemshop e classificação das peças, sem alterar os testes de 2.3. ALVOS: `painel/src/fontes/nuvemshop.ts`, `painel/src/classificar.ts`. VALIDADOR: `npm test`. TESTES: os de 2.3. DEPENDE DE: 2.3
- [x] 2.5 [claude] Conteúdo completo, com os testes escritos antes: leitura de YouTube e Instagram, renovação do token, digitação do TikTok, API e tela com ganho no período e gráfico. ALVOS: `painel/src/fontes/youtube.ts`, `painel/src/fontes/instagram.ts`, `painel/src/rotas/conteudo.ts`, `painel/publico/telas/conteudo.js`, `painel/test/conteudo.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-conteudo/spec.md`, `design.md` (decisões 9 e 10); conferir os nomes das métricas na documentação vigente do Instagram. DEPENDE DE: 1.2

## Onda 3

- [x] 3.1 [claude] Testes da consulta: resumo, pedido aberto, resultado por peça e telas em 360 pixels, um por cenário das três primeiras exigências e da última de `painel-telas`. ALVOS: `painel/test/consulta.test.ts`, `painel/test/telas-consulta.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-telas/spec.md`, tabela da API em `design.md`, `test/navegador.test.mjs` para o uso do navegador. DEPENDE DE: 2.2, 2.4
- [x] 3.2 [claude] API e telas Hoje, Pedidos e Produtos, sem alterar os testes de 3.1. ALVOS: `painel/src/rotas/consulta.ts`, `painel/publico/telas/hoje.js`, `painel/publico/telas/pedidos.js`, `painel/publico/telas/produtos.js`. VALIDADOR: `npm test`. TESTES: os de 3.1. DEPENDE DE: 3.1
- [x] 3.3 [claude] Testes dos ajustes: validação, histórico, autor, recálculo após gravar, tipo da peça, frete digitado e peça que voltou. ALVOS: `painel/test/ajustes.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-telas/spec.md` (Ajustes com histórico), tabela da API em `design.md`. DEPENDE DE: 2.2, 2.4
- [x] 3.4 [claude] API e tela de Ajustes, sem alterar os testes de 3.3. ALVOS: `painel/src/rotas/ajustes.ts`, `painel/publico/telas/ajustes.js`. VALIDADOR: `npm test`. TESTES: os de 3.3. DEPENDE DE: 3.3

## Onda 4

- [x] 4.1 [codex] Conferência do conjunto na `dev`: cada cenário dos cinco specs tem teste que falha sem o código, `npm test` passa, nenhum dado de cliente chega ao banco nas respostas falsas, e o serviço abre localmente com o banco vazio. ALVOS: `openspec/changes/painel-lucro/notas-orquestracao.md`. VALIDADOR: `npm test`. DEPENDE DE: 2.5, 3.2, 3.4

## Depois do merge, com o Lucas

- Criar o aplicativo sob medida só de leitura, a chave do YouTube e o token do Instagram; cadastrar os segredos; ligar o Access; publicar.
- Cadastrar custos, embalagem, alíquota do Simples e taxas do Nuvem Pago.
- Aceite: 10 pedidos conferidos à mão batem no centavo, e o total do mês bate com o painel da Nuvemshop.

Próximo passo: o Lucas olha o painel e autoriza o commit e o PR para a `dev`; depois, a lista "Depois do merge".
