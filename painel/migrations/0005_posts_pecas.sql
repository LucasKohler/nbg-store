alter table pecas add column foto text;
-- Só peças do catálogo do site: as de outros canais podem ser unidas a elas e deixar de existir
create table posts_pecas (
  post_id text not null references posts(id), peca_id text not null references pecas(id),
  criado_por text not null, criado_em text not null,
  primary key (post_id, peca_id)
);
create index posts_pecas_peca on posts_pecas (peca_id);
