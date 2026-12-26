-- 1 = chegou no cliente, 0 = a caminho, nulo = não enviado ou não dá para saber
alter table pedidos add column entregue integer;
