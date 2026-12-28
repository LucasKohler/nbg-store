# painel-estatisticas-mcp

Testes sem rede, com relógio fixo e dados inventados: o repositório é público. VALIDADOR de todas: `npm test`.

## Onda 1

- [x] 1.1 [claude] Servidor MCP só de leitura, com a consulta de cliente e testes por cenário. ALVOS: `painel/migrations/0008_contatos.sql`, `painel/src/clientes.ts`, `painel/src/fontes/nuvemshop.ts`, `painel/src/mcp.ts`, `painel/src/atendimento.ts`, `painel/src/tarefas.ts`, `painel/src/fila.ts`, `painel/src/acesso.ts`, `painel/src/config.ts`, `painel/src/tipos.ts`, `painel/src/index.ts`, `painel/src/rotas/`, `painel/test/mcp.test.ts`, `painel/README.md`. REF: `specs/painel-mcp/spec.md`. DEPENDE DE: nada

## Onda 2

- [x] 2.1 [claude] Tela Estatísticas e ferramenta `estatisticas`, com testes por cenário. ALVOS: `painel/src/rotas/estatisticas.ts`, `painel/publico/telas/estatisticas.js`, `painel/publico/app.js`, `painel/publico/index.html`, `painel/src/index.ts`, `painel/src/mcp.ts`, `painel/test/estatisticas.test.ts`. REF: `specs/painel-estatisticas/spec.md`. DEPENDE DE: 1.1

## Onda 3

- [x] 3.1 [claude] Carrinhos abandonados, contas das redes e melhor horário e formato. ALVOS: `painel/migrations/0009_fontes_extras.sql`, `painel/src/fontes/`, `painel/src/fila.ts`, `painel/src/tarefas.ts`, `painel/src/rotas/`, `painel/publico/telas/`, `painel/src/mcp.ts`, `painel/test/fontes-extras.test.ts`. REF: `specs/painel-fontes-extras/spec.md`. DEPENDE DE: 2.1

## Onda 4

- [ ] 4.1 [claude] Buscas do Google e gasto da Meta. ALVOS: `painel/src/fontes/`, `painel/src/gastos.ts`, `painel/src/rotas/`, `painel/publico/telas/`, `painel/src/mcp.ts`, `painel/test/fontes-extras.test.ts`. REF: `specs/painel-fontes-extras/spec.md`. DEPENDE DE: 3.1 e do acesso dado pelo Lucas

Aprovado pelo Lucas em 28/12/2026. Próximo passo: publicar a 1.1 com o ok dele.
