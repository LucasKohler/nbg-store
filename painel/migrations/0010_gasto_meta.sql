-- O gasto que a Meta informa, por dia e campanha. Em centavos, sem nada de quem viu o anúncio.
create table gasto_meta (
  dia text not null, campanha text not null, nome text not null, valor integer not null,
  primary key (dia, campanha)
);
