-- Resultado conferido de cada mês. Reabrir não apaga: marca quem reabriu e quando.
create table fechamentos (
  id integer primary key, mes text not null, -- 'AAAA-MM'
  dados text not null, -- JSON de `Fechado`, em src/fechamento.ts
  fechado_por text not null, fechado_em text not null, reaberto_por text, reaberto_em text
);
create unique index fechamentos_vigente on fechamentos (mes) where reaberto_em is null;
