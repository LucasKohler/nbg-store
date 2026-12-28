# Design

## Context

O painel guarda pedidos sem nenhum dado do cliente. A loja já tinha cerca de 1.550 pedidos antes de agosto de 2026, então o histórico guardado não basta para dizer quem é cliente novo. Os pedidos trazem `contact_identification`, `contact_email`, `coupon`, `discount_coupon` e `billing_province` sem a permissão `read_customers`; o estado da entrega vem em `fulfillment_orders`, que já é lido.

## Goals / Non-Goals

**Goals:** saber de onde vêm as vendas sem guardar dado pessoal; ligar post e peça com confirmação.

**Non-Goals:** cadastro de clientes, contato com cliente e atribuição de venda a post.

## Decisions

1. **Código por HMAC-SHA-256, com chave derivada de `CIFRA_CHAVE` e um rótulo próprio.** Um resumo simples do CPF seria descoberto por tentativa, porque há poucos CPFs possíveis. Trocar a senha interna muda todos os códigos e exige refazer a leitura do histórico; o README registra isso. A alternativa, pedir `read_customers` e guardar o id do cliente, daria ao painel acesso ao cadastro completo.
2. **Uma linha por compra paga em `compras`, separada de `pedidos`.** Ela guarda só o pedido, o código e a data. Uma tarefa única (`nuvemshop-clientes`) percorre todos os pedidos da loja pedindo só id, datas, situação, CPF e e-mail; depois, cada leitura normal mantém a tabela em dia. Guardar só a data da primeira compra seria menor, mas ficaria errado se essa compra fosse cancelada depois. Trazer os pedidos antigos inteiros gastaria centenas de chamadas de frete e mudaria os números de 2025.
3. **O estado vem da entrega e, na falta, de `billing_province`.** O campo `shipping_address` não é pedido, porque traz o endereço completo.
4. **O desconto do cupom é só informação.** A receita guardada já é líquida de desconto.
5. **A ligação aponta só para peças do catálogo do site.** As de outros canais podem ser unidas a elas e deixar de existir.
6. **A foto guardada é o endereço da versão de 240 pixels.** A original pesa cerca de oito vezes mais, e a lista pode ter mais de cem peças.

### Banco

```sql
-- 0004_clientes.sql
alter table pedidos add column uf text;
alter table pedidos add column cupom text; -- mais de um: 'A + B'
alter table pedidos add column desconto_cupom integer;
create table compras (pedido_id text primary key, cliente text not null, pago_em text not null); -- cliente: código, nunca o documento
create index compras_cliente on compras (cliente, pago_em);
-- 0005_posts_pecas.sql
alter table pecas add column foto text;
create table posts_pecas (
  post_id text not null references posts(id), peca_id text not null references pecas(id),
  criado_por text not null, criado_em text not null, primary key (post_id, peca_id)
);
create index posts_pecas_peca on posts_pecas (peca_id);
```

### API

| Rota | Entrada | Saída |
|---|---|---|
| `GET /api/clientes?de=&ate=` | período | `{ cupons, estados, clientes, preparando }` |
| `GET /api/pecas?busca=` | texto | até 20 `{ id, nome, foto }` do catálogo |
| `GET /api/conteudo/post?id=` | como hoje | ganha `pecas`, `sugestoes` (até 5) e `vendas: { dias, antes, depois }` ou nulo |
| `POST /api/conteudo/post/pecas` | `{ post, pecas: id[] }` | `200`; a lista enviada substitui a anterior |
| `GET /api/produtos`, `GET /api/peca` | como hoje | ganham `foto`; a peça ganha `posts` |

Cada linha de `cupons`, `estados` e `clientes` = `{ chave, pedidos, vendas, medio, lucro, margem, incompletos, desconto }`, com `incompletos` como em `/api/resumo`. Chave nula é "sem cupom" ou "sem estado". Chaves de `clientes`: `novo`, `voltou`, `sem_dado`.

## Risks / Trade-offs

- **A loja pode não devolver CPF ou e-mail em pedidos antigos** → contam como "sem dado", com a quantidade na tela. Conferir na primeira leitura real.
- **CPF num pedido e só e-mail em outro** → o mesmo cliente conta como dois. A loja pede CPF na compra, então deve ser raro.
- **Primeira compra devolvida depois do envio** → o cliente continua contando como quem já comprou. Cancelada antes do envio, deixa de contar.
- **Limite de chamadas do plano grátis** → o histórico anda uma página por execução, sem chamada extra por pedido.

## Paralelismo

1. **Arquivos por módulo.** Clientes: `painel/src/clientes.ts`, `painel/src/rotas/clientes.ts`, `painel/publico/telas/vendas.js`. Peças e posts: `painel/src/ligacao.ts`, `painel/src/rotas/conteudo.ts`, `painel/publico/telas/produtos.js`, `painel/publico/telas/peca.js`, `painel/publico/telas/post.js`.
2. **Arquivos disputados.** As duas fatias mexem em `fontes/nuvemshop.ts`, `index.ts`, `previa.ts` e `README.md`. Por isso andam em sequência.
3. **Contratos.** Banco e API acima estão fechados.
4. **Sequencial.** Cada onda tem uma tarefa só: a mesma sessão implementa tudo, e os testes vêm antes do código no mesmo worktree, porque há dado pessoal e dinheiro envolvidos.
