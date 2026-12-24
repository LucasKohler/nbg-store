# Notas: painel-lucro

- **24/12/2026.** Por pedido do Lucas, o Claude implementou direto, sem a fábrica, e o Codex (`gpt-6.2-sol`, `medium`) revisou.
- **Provas:** `npm test` com 110 testes; tipos conferidos em `src`; migração e consultas rodadas no wrangler local, com D1; 17 defeitos plantados, todos pegos pelos testes.
- **Revisão R1** (dinheiro, acesso, telas): o terminal só leitura do Codex não abre neste Windows, então os arquivos foram no próprio pedido. A parte de acesso veio vazia. Corrigidos: estorno misto sem valor, frete do cliente desconhecido, quantidade inválida, linha sem código, devolução por unidade, marca de volta em peça trocada, conta concorrente, tipo gravado sem recálculo, entrada malformada, foco e volta dos filtros, motivos no começo do mês.
- **Revisão R2** (acesso, conteúdo, dinheiro): corrigidos conta com custo ou tipo antigo, tipo e fila no mesmo lote, forma de pagamento ausente, cancelado com valor na lista, série com dia sem dado, exemplo de link. As correções da R2 têm testes, mas não passaram por uma terceira rodada.
- **Justificados:** pedido pago sem `paid_at` usa a data de criação, porque falhar travaria todas as leituras; tolerância de 60 s no início da identidade; chave nova do Access espera até 1 minuto; aviso pode repetir se a resposta do Telegram se perder; token inicial do Instagram precisa ser o longo; estorno parcial é tratado como da peça.
- **Falta provar com dados reais:** taxa em `merchant_charges`, fretes em `fulfillment_orders`, os 10 ms do plano grátis com 50 pedidos por página.
