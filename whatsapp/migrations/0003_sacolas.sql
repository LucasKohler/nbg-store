create table sacolas (
  codigo       text primary key,       -- código da sacola no tema
  origem       text not null,          -- janelinha ou cadastro
  telefone     text,                   -- só quando ligado ao WhatsApp ou no cadastro
  nome         text,                   -- primeiro nome conhecido
  itens        text not null,          -- JSON com nomes e quantidades
  pecas        integer not null,       -- soma das quantidades
  criada_em    text not null,
  mudou_em     text not null,
  ligada_em    text,
  lembrete_em  text,
  cupom_em     text
);

create index idx_sacolas_mudou_em on sacolas (mudou_em);
create index idx_sacolas_telefone on sacolas (telefone);
