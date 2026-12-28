-- Só pedidos do site. Nada aqui identifica a pessoa sem a senha interna.
alter table pedidos add column uf text;
alter table pedidos add column cupom text; -- mais de um: 'A + B'
alter table pedidos add column desconto_cupom integer; -- só informação: a receita já é líquida
-- Uma linha por compra paga, inclusive as antigas, que não estão em `pedidos`
create table compras (
  pedido_id text primary key,
  cliente text not null, -- código calculado com a senha interna, nunca o documento
  pago_em text not null
);
create index compras_cliente on compras (cliente, pago_em);
