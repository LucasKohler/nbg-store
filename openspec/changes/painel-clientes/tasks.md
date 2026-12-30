# painel-clientes

Referências: `design.md` (banco e API) e `specs/`. Nenhuma dependência nova. Testes sem rede e com relógio fixo, usando `painel/test/apoio.ts`. Nomes, CPFs e valores inventados: o repositório é público.

## Onda 1

- [x] 1.1 [claude] Testes de cupons, estados e clientes, um por cenário de `painel-clientes`, inclusive a busca por dado pessoal em todas as tabelas, no log e nas respostas. Devem falhar por falta de implementação. ALVOS: `painel/test/clientes.test.ts`, `painel/test/telas-clientes.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-clientes/spec.md`, `design.md`. DEPENDE DE: nada

## Onda 2

- [x] 2.1 [claude] Leitura de cupom, estado e código do cliente, leitura única do histórico e os três cartões em Vendas, sem alterar os testes de 1.1. ALVOS: `painel/migrations/0004_clientes.sql`, `painel/src/clientes.ts`, `painel/src/cifra.ts`, `painel/src/fontes/nuvemshop.ts`, `painel/src/fila.ts`, `painel/src/tarefas.ts`, `painel/src/rotas/clientes.ts`, `painel/src/index.ts`, `painel/publico/telas/vendas.js`, `painel/publico/estilo.css`, `painel/previa.ts`, `painel/README.md`. VALIDADOR: `npm test`. TESTES: os de 1.1. DEPENDE DE: 1.1

## Onda 3

- [x] 3.1 [claude] Testes de fotos e de posts ligados a peças, um por cenário de `painel-pecas-posts`. Devem falhar por falta de implementação. ALVOS: `painel/test/posts-pecas.test.ts`, `painel/test/telas-posts-pecas.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-pecas-posts/spec.md`, `design.md`. DEPENDE DE: 2.1

## Onda 4

- [x] 4.1 [claude] Foto nas peças, escolha das peças do post e comparação de vendas, sem alterar os testes de 3.1. ALVOS: `painel/migrations/0005_posts_pecas.sql`, `painel/src/ligacao.ts`, `painel/src/fontes/nuvemshop.ts`, `painel/src/rotas/consulta.ts`, `painel/src/rotas/conteudo.ts`, `painel/src/index.ts`, `painel/publico/base.js`, `painel/publico/estilo.css`, `painel/publico/telas/produtos.js`, `painel/publico/telas/peca.js`, `painel/publico/telas/post.js`, `painel/previa.ts`, `painel/README.md`. VALIDADOR: `npm test`. TESTES: os de 3.1. DEPENDE DE: 3.1

## Depois de cada merge, com o ok do Lucas

- Aplicar a migração no banco, publicar e conferir as telas no Chrome dele.
- Depois da primeira fatia, e só com a releitura atual terminada: reler os pedidos desde 01/01/2026.

Próximo passo: publicar, com o ok do Lucas.
