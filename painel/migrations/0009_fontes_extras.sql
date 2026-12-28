-- Carrinhos abandonados: sem nome, contato, endereço nem link. `itens`: [{ peca, nome, quantidade }]
create table carrinhos (
  id text primary key, criado_em text not null, valor integer not null, concluido_em text, itens text not null default '[]'
);
create index carrinhos_criado on carrinhos (criado_em);
-- Números da conta em cada rede. `recorte` separa um número em partes, como a idade do público. Vazio é o total
create table medidas_conta (
  rede text not null, dia text not null, metrica text not null, recorte text not null default '', valor integer not null,
  primary key (rede, metrica, recorte, dia)
);
alter table posts add column formato text;
