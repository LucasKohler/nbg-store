create table avisos (
  chave        text primary key,       -- impede repetição
  tipo         text not null,
  pedido       text not null,          -- número do pedido
  origem_id    text not null,          -- id do pedido ou do checkout na Nuvemshop, para reler antes de entregar
  criado_em    text not null,
  mudou_em     text not null,          -- última mudança de situação
  mensagem_id  integer,                -- cartão no Telegram; vazio = ainda não saiu
  telefone     text,                   -- só quando sai pela Meta
  wamid        text unique,
  situacao     text not null default 'novo',
                                       -- novo, enviando, enviado, entregue, lido, falhou, incerto, descartado
  tentativas   integer not null default 0,
  enviado_em   text,
  enviado_por  text,                   -- nome de quem tocou, ou 'automatico'
  custo        real not null default 0, -- estimado; soma do mês controla o teto
  recuperado   text                    -- ID (Nuvemshop) do pedido feito após o lembrete
);

create table conversas (
  wa_id            text primary key,
  topico_id        integer not null unique,
  ultima_recebida  text not null       -- controla a janela de 24 h
);

create table preferencias (
  telefone     text primary key,       -- formato internacional, com o nono dígito normalizado
  saiu_em      text,                   -- não quer mais ofertas
  problema_em  text                    -- marcado com /problema
);

create table recebidas (
  wamid        text primary key,       -- impede mensagem repetida no tópico
  recebida_em  text not null
);

create table estado (
  nome   text primary key,             -- 'cursor', 'ultimo_ciclo'
  valor  text not null
);
