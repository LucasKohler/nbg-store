-- Dinheiro em centavos; percentuais em centésimos de 1%; dias no fuso de São Paulo.
create table pecas (
  id text primary key, nome text not null, tipo text, tipo_manual integer not null default 0,
  serie text, link text, ajustado_por text, atualizado_em text not null
);
create table custos (
  id integer primary key, alvo text not null, valor integer not null,
  vale_desde text not null, criado_por text not null, criado_em text not null
); -- alvo: 'tipo:<tipo>', 'peca:<id>', 'embalagem', 'imposto'
create table taxas (
  id integer primary key, canal text not null, regra text not null,
  percentual integer not null, fixo integer not null default 0,
  vale_desde text not null, criado_por text not null, criado_em text not null
); -- regra: 'pix', 'boleto', 'debito', 'outro', 'cartao_1x' a 'cartao_24x'
create table pedidos (
  id text primary key, canal text not null, numero text not null,
  situacao text not null, -- 'pendente', 'pago', 'enviado', 'cancelado', 'devolvido'
  criado_em text not null, pago_em text, enviado_em text,
  receita integer not null, estornado integer default 0, -- nulo = estorno sem valor informado
  frete_cliente integer, frete_loja integer, -- nulo = a loja não informou
  frete_digitado integer,
  forma_pagamento text, parcelas integer,
  taxa_estimada integer, taxa_confirmada integer,
  embalagem integer, imposto integer, lucro integer,
  pendencias text not null default '[]', -- motivos: 'tipo','custo','embalagem','imposto','taxa','frete','frete_cliente','estorno'
  ajustado_por text, atualizado_em text not null,
  versao integer not null default 1 -- sobe a cada gravação: a conta feita sobre outra versão não entra
);
create index pedidos_pago on pedidos (pago_em, canal);
create table itens (
  pedido_id text not null references pedidos(id), linha integer not null,
  peca_id text not null references pecas(id), variacao text,
  quantidade integer not null, valor integer not null, -- total da linha após descontos
  custo integer, voltou integer not null default 0, -- unidades que voltaram para venda
  primary key (pedido_id, linha)
);
create index itens_peca on itens (peca_id);
create table posts (
  id text primary key, rede text not null, publicado_em text, titulo text,
  link text not null, lido_em text
); -- id: 'youtube:<id>', 'instagram:<id>', 'tiktok:<id>'
create table medidas (
  post_id text not null references posts(id), dia text not null,
  views integer, curtidas integer, comentarios integer, compartilhamentos integer,
  salvos integer, alcance integer, tempo_medio integer, -- na unidade informada pela rede
  digitado_por text,
  primary key (post_id, dia)
);
create table tarefas (
  fonte text primary key, cursor text, proxima_em text not null, reservada_ate text,
  falhas integer not null default 0, avisada integer not null default 0,
  ultimo_erro text, ultima_ok text
);
create table conexoes (fonte text primary key, dados text not null, expira_em text not null, avisada integer not null default 0);

-- Taxas do Nuvem Pago, a conferir em Ajustes antes de usar os números
insert into taxas (canal, regra, percentual, fixo, vale_desde, criado_por, criado_em) values
  ('site', 'pix', 99, 0, '2026-01-01', 'inicial', '2026-01-01T03:00:00.000Z'),
  ('site', 'cartao_1x', 369, 35, '2026-01-01', 'inicial', '2026-01-01T03:00:00.000Z');
