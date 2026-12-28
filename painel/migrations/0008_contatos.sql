-- Para achar no atendimento o pedido de quem escreveu. Só o código do telefone, calculado com a senha interna
create table contatos (
  pedido_id text primary key,
  telefone text not null
);
create index contatos_telefone on contatos (telefone);
