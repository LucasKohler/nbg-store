# painel-analytics
Trilha: Curta
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
## Contrato
Problema: com o filtro de um ano, o valor das compras por origem sai errado. A maior parte das compras chega ao Google Analytics sem código e com valor zero, e até 17/10/2026 as que tinham código chegavam multiplicadas por 100. Além disso, o Lucas quer ver tudo o que importa do Analytics no painel, sem abrir o Google.
Cenários:
1. WHEN uma compra do Analytics traz o código do pedido (id ou número) THEN o valor mostrado é o do pedido no painel, e o valor do Analytics é ignorado.
2. WHEN a compra vem sem código THEN ela é ligada ao pedido do site feito no horário mais próximo, de até 60 minutos antes a 5 minutos depois, e cada pedido só é usado uma vez.
3. WHEN nenhum pedido combina THEN a compra não ganha valor, e a tela diz quantas ficaram assim.
4. WHEN o pedido não foi pago ou foi cancelado THEN ele não soma valor.
5. WHEN a tela Analytics abre THEN mostra quem está no site agora, visitas, visitantes, tempo, compras por visita, caminho até a compra, origens, campanhas, páginas, entradas, buscas, aparelhos, estados, cidades, horários e quem é novo ou voltou, com a comparação do período anterior nos números principais.
6. WHEN o Google falha THEN só a tela Analytics fica sem dado; se falha só o "agora", o resto aparece.
7. WHEN a tela Vendas abre THEN ela aponta para a tela Analytics e não consulta o Google.
Fora de escopo: guardar números do Analytics no banco; corrigir o que já está gravado no Google; qualquer escrita no Analytics.
Risco e como desfazer: `git revert` e nova publicação. Nada muda no banco.
Dependências novas: nenhuma
Migração: nenhuma
## Notas técnicas
O horário do Analytics é o da propriedade, em São Paulo. Cada lote da API aceita até 5 relatórios, por isso são vários lotes ao mesmo tempo.
