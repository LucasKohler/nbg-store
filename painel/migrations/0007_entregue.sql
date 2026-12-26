-- 1 = chegou no cliente, 0 = a caminho, nulo = não enviado ou o canal não informou
alter table pedidos add column entregue integer;
-- Os pedidos dos últimos 45 dias são lidos de novo na próxima vez, para trazer a entrega
update tarefas set cursor = json_object('desde', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-45 days'), 'pagina', 1, 'inicio', null)
where fonte = 'nuvemshop-pedidos' and cursor is not null;
