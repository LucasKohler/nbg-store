# painel-importacao
Trilha: Curta
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
## Contrato
Problema: Shopee, TikTok Shop e os vídeos do TikTok não abrem API para a loja. O Lucas pediu entrada manual, para uma IA copiar os números no navegador dele e enviar ao painel. Hoje só dá para digitar um vídeo por vez.
Cenários:
1. WHEN alguém cola ou anexa uma tabela de pedidos da Shopee ou do TikTok Shop THEN cada pedido entra com o canal, as peças e o lucro calculado
2. WHEN a mesma tabela é enviada de novo THEN nada duplica, e campo vazio não apaga valor já gravado
3. WHEN um relatório de repasses traz taxas, frete ou estorno de pedidos já enviados THEN só esses valores mudam, e os pedidos não encontrados são listados
4. WHEN falta taxa ou frete da loja THEN o pedido fica incompleto, com o motivo, e a taxa do Nuvem Pago nunca é usada nele
5. WHEN uma linha tem valor ilegível THEN o lote é recusado com o número da linha e a coluna, sem gravar nada dele
6. WHEN a tabela tem coluna desconhecida, como nome ou endereço do cliente THEN ela é recusada antes de sair do navegador, e o servidor também recusa
7. WHEN o item é um kit THEN é preciso informar quantas peças ele tem, e o custo conta todas
8. WHEN a peça tem o mesmo nome no site THEN Produtos soma os canais na mesma peça
9. WHEN alguém envia vários vídeos do TikTok de uma vez THEN cada um entra como na digitação, com autor e dia
10. WHEN há mais de um canal THEN Hoje separa o mês por canal, e Pedidos e Produtos filtram por canal
Fora de escopo: API da Shopee e do TikTok, leitura de arquivo `.xlsx`, envio agendado, aviso de prazo da Shopee, estoque, fechamento do mês e qualquer escrita nas lojas.
Risco e como desfazer: `git revert` basta para o código. Os pedidos importados ficam com `canal` próprio e podem ser apagados por ele.
Dependências novas: nenhuma
Migração: nenhuma
## Notas técnicas
- A IA usa a mesma tela e o mesmo login da pessoa. Não há chave nova nem rota pública.
- `pedidos.id` é `<canal>:<número>`. A peça é a do site quando o nome é igual; senão, `<canal>:<nome>`.
- Reenvio sem todas as peças do pedido é recusado, a não ser que a pessoa escolha trocar a lista. Cada peça mantém a sua linha, e com ela a marca de "voltou".
- Peça importada antes do catálogo do site passa a ser a do site na leitura diária de produtos ou na importação seguinte.
- Ao juntar peças, custos dados à mão em dois canais seguem a regra de Ajustes: na mesma data, vale o último digitado. Tipos à mão diferentes não passam: fica o do site.
- Devolvido sem valor de estorno fica incompleto, mesmo que antes da devolução o estorno fosse zero.
- Pedidos e repasses só gravam se nada mudou desde a leitura; senão, leem de novo, até três vezes.
- Telefone, documento, CEP e e-mail são recusados também nos campos de texto. Nome de pessoa colado na coluna da peça não dá para reconhecer: a conferência é de quem envia.
- Em marketplace, o frete do cliente é zero: ele não passa pela loja.
- Também entram os 2 achados baixos da última revisão do painel: pedido pendente aparecia como "refazendo a conta", e a taxa estimada velha saía durante o recálculo.
- Prova: 151 testes no conjunto, 33 deles novos (31 em `painel/test/importar.test.ts` e dois em `telas.test.ts`).
