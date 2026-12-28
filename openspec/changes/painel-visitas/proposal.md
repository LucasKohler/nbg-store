# painel-visitas
Trilha: Curta
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
## Contrato
Problema: o painel mostra as vendas, mas não quantas pessoas visitaram a loja, de onde vieram e onde desistiram. O Google Analytics da loja tem isso desde 2023.
Cenários:
1. WHEN a tela Vendas abre com um período THEN mostra visitas por dia, a variação contra o período anterior, as etapas visita, sacola, pagamento e compra, e as visitas por caminho e por site ou rede.
2. WHEN o Google falha ou recusa a chave THEN só esses quadros ficam sem dado, e o registro leva só o código do erro.
3. WHEN a chave não está cadastrada THEN a tela diz que falta ligar o Google Analytics.
4. WHEN o canal escolhido não é o site THEN o painel não consulta o Google e diz que as visitas só existem para o site.
5. WHEN o período passa de hoje THEN a consulta vai só até hoje.
Fora de escopo: guardar os números no banco; ligar pedido a campanha; a etapa "viu a peça", que o tema não envia; qualquer escrita no Analytics.
Risco e como desfazer: `git revert`, nova publicação e apagar a chave no Google Cloud. Nada muda no banco. A chave só lê o Analytics.
Dependências novas: nenhuma
Migração: nenhuma
## Notas técnicas
A consulta é feita na hora, sem cópia no banco: as visitas não se somam entre relatórios guardados, e qualquer período desde 2023 funciona sem carga inicial. A entrada usa conta de serviço com assinatura RS256 do próprio Worker.
