# lembrete-sacola
Trilha: Completa (dado pessoal, entrada pública e mensagem a cliente)
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
Situação: aprovada pelo Lucas em 29/12/2026 ("Pode construir"), com tudo desligado
## Contrato
Problema: o lembrete atual só alcança quem chega ao pagamento. O Lucas quer lembrar também quem só colocou na sacola, em dois casos: quem pediu o cupom na janelinha e quem está logado com telefone no cadastro.

Cenários da janelinha:
1. WHEN a sacola passa a ter exatamente 1 peça e a pessoa ainda não viu a janelinha THEN ela abre, uma vez.
2. WHEN a pessoa fecha THEN não abre de novo por 30 dias naquele navegador.
3. WHEN há 2 peças ou mais, ou a pessoa está na finalização THEN não abre (o desconto progressivo já é maior e o cupom sairia).
4. WHEN toca em "Receber cupom no WhatsApp" THEN abre a conversa com a loja com a mensagem pronta e um código aleatório daquela sacola. A loja só conhece o número quando a pessoa envia.
5. WHEN o serviço recebe a mensagem com código válido THEN responde uma vez com o cupom VOLTA5, liga a sacola ao número e copia a conversa para o Telegram.
6. WHEN o código é inválido, vencido (24 h) ou já usado por outro número THEN não liga sacola nenhuma; a pessoa recebe o cupom, que não é segredo, e a conversa segue para o atendimento.

Cenários do cliente conhecido:
7. WHEN um cliente logado, com telefone no cadastro, muda a sacola THEN o serviço guarda a sacola dele, depois de conferir na Nuvemshop que id, e-mail e telefone são do mesmo cadastro.
8. WHEN os dados não batem THEN nada é guardado e a resposta é igual à de sucesso, sem revelar se o cadastro existe.

Cenários do envio:
9. WHEN a sacola fica 2 h parada, entre 8h e 21h, com menos de 24 h THEN sai um lembrete só, com o link da sacola.
10. WHEN a pessoa comprou, esvaziou a sacola, pediu SAIR ou recebeu oferta nas últimas 48 h THEN não sai. A resposta com o cupom não conta como oferta.
11. WHEN existe também carrinho abandonado da Nuvemshop para o mesmo número THEN sai um lembrete só.
12. WHEN a pessoa escreveu para a loja há menos de 24 h THEN o lembrete vai como mensagem comum, sem custo de modelo. Senão, usa os modelos já aprovados, dentro do teto de R$ 100.
13. WHEN o mesmo endereço de internet faz pedidos demais THEN o serviço recusa.
14. WHEN o serviço está fora do ar THEN a loja funciona igual: nada trava a sacola nem a compra.

15. WHEN o cliente conhecido tem 1 peça THEN o lembrete vai sem cupom, pelo modelo de `MODELO_SEM_CUPOM`; com o nome vazio, não sai (para não ensinar a largar 1 peça em troca do VOLTA5).

Dados guardados: código, telefone, nomes e quantidades das peças e horários. Apagados após 7 dias.
Fora de escopo: remontar a sacola em outro aparelho, e-mail, anúncios, cupom novo, avisos na finalização.
Risco e como desfazer: cada parte tem sua chave (`cupom_sacola` e `sacola` em `AVISOS_AUTOMATICOS`), e nasce desligada. No tema, desligar a janelinha é uma opção do painel.
Dependências novas: nenhuma
Migração: tabela nova `sacolas` no banco do serviço. Nenhum dado existente muda.
Fatias: 1) serviço: entrada, tabela e lembrete; 2) serviço: resposta com o cupom; 3) tema: janelinha e envio da sacola; 4) tema: aviso do WhatsApp no cadastro e linha na política de privacidade.
Antes de ligar: ver um envio real do lembrete atual e testar as duas partes só com o número do Lucas.
## Notas técnicas
Pedir o cupom pelo WhatsApp, em vez de digitar o número, prova que o número é da pessoa, impede cadastrar o de outra e deixa a conversa aberta por 24 h.
O botão dos modelos atuais tem começo fixo na loja: usar `comprar/`. A sacola só aparece cheia no mesmo navegador.
O tema tem `customer.phone`, `customer.email` e `customer.name`. **Verificar** se expõe o id do cliente.
**Verificar** se o cupom VOLTA5 ainda aceita uso sem limite por cliente e a data de validade.
## Interface entre tema e serviço
`POST {URL}/sacola`, corpo JSON em `text/plain` (sem consulta prévia do navegador), até 4 KB: `{"codigo":"<12 de A-HJ-NP-Z2-9>","origem":"janelinha"|"cadastro","itens":[{"nome":"...","quantidade":1}],"email":"...","telefone":"..."}`. E-mail e telefone só em `cadastro`. Resposta sempre 204 sem corpo; 403 para outra origem, 413 para corpo grande, 429 no limite.
Mensagem pronta do WhatsApp: `Oi! Quero meu cupom da NBG Store. Sacola: <codigo>`.
A sacola anônima só é enviada depois do toque em "Receber cupom no WhatsApp".
