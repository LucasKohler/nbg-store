# painel-telas
Trilha: Curta
Orquestrador: Claude · Revisor: agy
## Contrato
Problema: o painel mostra o lucro, mas não compara períodos, não diz o que fazer primeiro e não abre a conta de uma peça ou de um post. O Lucas aprovou em 24/12/2026 o protótipo do Stitch com o visual novo e as telas detalhadas. Este change leva esse visual ao painel com números lidos do banco.
Cenários:
1. WHEN o Lucas abre o painel THEN a Visão geral mostra lucro, vendas, pedidos e ticket médio do período, comparados com os mesmos dias do mês anterior (ou com os dias logo antes, se o período não começa no dia 1), e uma lista do que falta fazer, em que cada item leva para onde ele se resolve.
2. WHEN não há pedido no período anterior THEN a tela diz que não há com o que comparar, sem variação inventada.
3. WHEN o período ou o canal muda numa tela THEN a escolha vai junto para as outras telas e fica no endereço.
4. WHEN o Lucas abre o Financeiro THEN o demonstrativo soma só os pedidos com a conta completa, as linhas somam o lucro, a tela diz quantos pedidos ficaram fora, e a planilha baixa com os mesmos números.
5. WHEN o Lucas filtra os pedidos sem frete, digita o valor na linha e aperta Enter THEN o frete é gravado, o pedido sai da lista, o foco vai para o próximo e dá para desfazer. Valor ilegível é recusado sem gravar.
6. WHEN o Lucas abre uma peça THEN vê o lucro por unidade, as vendas por tamanho, canal e dia, e testa um preço sem gravar nada.
7. WHEN um dado ainda não existe THEN a tela diz o que falta para mostrar, e nunca um número estimado sem a etiqueta "estimado".
8. WHEN qualquer tela abre em 360 pixels THEN nada desliza de lado.
Fora de escopo: gastos fixos, anúncios, fechamento de mês, cupons, estado e tipo de cliente, estoque e foto, ligação entre post e peça, Google Analytics e retenção de vídeo. Entram num change seguinte.
Risco e como desfazer: só leitura do banco e telas; `git revert` e nova publicação bastam.
Dependências novas: nenhuma
Migração: nenhuma
## Notas técnicas
- `src/somas.ts` concentra as somas que Resumo, Produtos e a peça usam, para as telas não divergirem.
- O Resumo lê pedidos e itens uma vez só, cobrindo o período, o anterior e os seis meses do gráfico.
- A política de segurança da página não mudou: sem estilo no HTML e sem imagem de fora. As larguras das barras são postas pelo JavaScript.
