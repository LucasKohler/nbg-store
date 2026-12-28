# painel-gastos

Referências: `design.md` (banco e API) e `specs/`. Nenhuma dependência nova. Testes sem rede e com relógio fixo, usando `painel/test/apoio.ts`. Valores inventados: o repositório é público.

## Onda 1

- [x] 1.1 [claude] Testes de gastos e lucro final, um por cenário de `painel-gastos`, com os valores do spec. Devem falhar por falta de implementação. ALVOS: `painel/test/gastos.test.ts`, `painel/test/telas-gastos.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-gastos/spec.md`, `design.md`. DEPENDE DE: nada

## Onda 2

- [x] 2.1 [claude] Cadastro de gastos fixos e anúncios, lucro final nas telas e na planilha, sem alterar os testes de 1.1. ALVOS: `painel/migrations/0002_gastos.sql`, `painel/src/gastos.ts`, `painel/src/rotas/gastos.ts`, `painel/src/rotas/resumo.ts`, `painel/src/index.ts`, `painel/publico/app.js`, `painel/publico/base.js`, `painel/publico/estilo.css`, `painel/publico/telas/gastos.js`, `painel/publico/telas/financeiro.js`, `painel/publico/telas/geral.js`, `painel/previa.ts`, `painel/README.md`. VALIDADOR: `npm test`. TESTES: os de 1.1. DEPENDE DE: 1.1

## Onda 3

- [x] 3.1 [claude] Testes do fechamento, um por cenário de `painel-fechamento`. Devem falhar por falta de implementação. ALVOS: `painel/test/fechamento.test.ts`, `painel/test/telas-fechamento.test.ts`. VALIDADOR: `npm test`. REF: `specs/painel-fechamento/spec.md`, `design.md`. DEPENDE DE: 2.1

## Onda 4

- [x] 4.1 [claude] Fechar e reabrir o mês, e números guardados nas telas, sem alterar os testes de 3.1. ALVOS: `painel/migrations/0003_fechamentos.sql`, `painel/src/fechamento.ts`, `painel/src/rotas/fechamento.ts`, `painel/src/rotas/gastos.ts`, `painel/src/rotas/resumo.ts`, `painel/src/datas.ts`, `painel/src/http.ts`, `painel/src/index.ts`, `painel/publico/app.js`, `painel/publico/base.js`, `painel/publico/telas/fechar.js`, `painel/publico/telas/gastos.js`, `painel/publico/telas/financeiro.js`, `painel/publico/telas/geral.js`, `painel/previa.ts`, `painel/README.md`. VALIDADOR: `npm test`. TESTES: os de 3.1. DEPENDE DE: 3.1

## Depois de cada merge, com o ok do Lucas

- Aplicar a migração no banco, publicar e conferir as telas no Chrome dele.
- Depois da primeira fatia: reler os pedidos desde 01/01/2026.

Próximo passo: publicar, com o ok do Lucas.
