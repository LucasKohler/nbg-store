-- O que a loja gasta fora dos pedidos. Dinheiro em centavos.
create table gastos_fixos (
  id integer primary key, nome text not null, valor integer not null, -- por mês; zero encerra
  vale_desde text not null, -- 'AAAA-MM'
  criado_por text not null, criado_em text not null
);
create table anuncios (
  id integer primary key, plataforma text not null, -- 'meta', 'google', 'tiktok', 'shopee', 'outra'
  de text not null, ate text not null, -- os dois dias contam e ficam no mesmo mês
  valor integer not null,
  criado_por text not null, criado_em text not null, apagado_por text, apagado_em text
);
