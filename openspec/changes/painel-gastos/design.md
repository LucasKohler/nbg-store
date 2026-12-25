# Design

## Context

O lucro fica gravado por pedido, e `painel/src/somas.ts` concentra as somas de todas as telas. `GET /api/resumo` alimenta a Visão geral e o Financeiro. Os gastos são da loja inteira, sem vínculo com pedido.

## Goals / Non-Goals

**Goals:** um só lugar para a conta do lucro final; histórico sem apagar nada; mês fechado que não muda sozinho.

**Non-Goals:** contabilidade completa e rateio de gasto por canal, peça ou pedido.

## Decisions

1. **Gasto fixo só com registros novos, por nome e mês.** Igual a `custos`: o passado não muda quando o valor muda, e o autor fica registrado. A alternativa, uma linha por gasto e por mês, exigiria copiar tudo todo mês.
2. **Anúncio como intervalo de datas.** Combina com o relatório das plataformas e aceita depois uma leitura automática, com um registro por dia. A alternativa, um total por mês, deixaria errada a comparação do mês em andamento.
3. **Divisão por dias com soma acumulada.** A parte dos dias `a` a `b`, de um gasto que cobre `n` dias, é `arredonda(v*b/n) − arredonda(v*(a−1)/n)`. As partes sempre somam `v`.
4. **Fechamento é uma cópia, sem trava.** Travar pedidos antigos impediria a leitura da loja e a correção de custo. A cópia guarda os números, e a diferença para a conta atual aparece na tela.
5. **O fechamento confere o número visto.** O envio traz o lucro final mostrado na conferência. O servidor refaz a conta e recusa se for outro. Um índice único parcial impede dois fechamentos do mesmo mês.

### Banco

```sql
-- 0002_gastos.sql
create table gastos_fixos (
  id integer primary key, nome text not null, valor integer not null,
  vale_desde text not null, -- 'AAAA-MM'
  criado_por text not null, criado_em text not null
);
create table anuncios (
  id integer primary key, plataforma text not null, -- 'meta', 'google', 'tiktok', 'shopee', 'outra'
  de text not null, ate text not null, valor integer not null, -- dias inclusive, no mesmo mês
  criado_por text not null, criado_em text not null, apagado_por text, apagado_em text
);
-- 0003_fechamentos.sql
create table fechamentos (
  id integer primary key, mes text not null, dados text not null, -- JSON de `Fechado`
  fechado_por text not null, fechado_em text not null, reaberto_por text, reaberto_em text
);
create unique index fechamentos_vigente on fechamentos (mes) where reaberto_em is null;
```

### API

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/gastos?mes=` | mês | `{ hoje, mes, fixos, historico, anuncios }` |
| `POST /api/gastos/fixos` | `{ nome, valor, mes }` | `201` |
| `POST /api/gastos/anuncios` | `{ plataforma, de, ate, valor }` | `201 { id }` |
| `POST /api/gastos/anuncios/:id` | `{ apagado: true \| false }` | `200`; desfazer também recusa datas repetidas |
| `GET /api/resumo` | como hoje | ganha `gastos`, `lucroFinal` e `faltaGasto` no período, no anterior e nos meses. `faltaGasto` é o primeiro mês sem gasto fixo, ou nulo |
| `GET /api/fechamento?mes=` | mês | `{ mes, liberadoEm, itens, atual, antes, fechado, diferenca }` |
| `POST /api/fechamento` | `{ mes, lucroFinal }` | `201`, ou `400` com o motivo |
| `POST /api/fechamento/reabrir` | `{ mes }` | `200` |

`gastos` = `{ fixos: { nome, valor }[], anuncios: { plataforma, valor }[], totalFixos, totalAnuncios }`, já na proporção do período. `Fechado` = `{ versao: 1, ...saída de somarPedidos, gastos, lucroFinal }`.

## Risks / Trade-offs

- **Custo contado duas vezes** (por exemplo, imposto mensal que já está na alíquota) → aviso na tela de gastos.
- **Proporção por dia não é a data do pagamento** → a tela informa "24 de 31 dias"; no mês inteiro entra o valor cheio.
- **Mudança futura no formato do fechamento** → o campo `versao` permite ler os antigos.

## Paralelismo

1. **Arquivos por módulo.** Gastos: `painel/src/gastos.ts`, `painel/src/rotas/gastos.ts`, `painel/publico/telas/gastos.js`. Fechamento: `painel/src/rotas/fechamento.ts`, `painel/publico/telas/fechar.js`.
2. **Arquivos disputados.** As duas fatias mexem em `rotas/resumo.ts`, `index.ts`, `app.js`, `telas/financeiro.js` e `telas/geral.js`. Por isso andam em sequência.
3. **Contratos.** Banco e API acima estão fechados.
4. **Sequencial.** Cada onda tem uma fatia só: o fechamento guarda o lucro final que a primeira fatia cria. Como é conta de dinheiro, os testes vêm antes do código, no mesmo worktree, e cada etapa fica na sua onda porque depende da anterior.
