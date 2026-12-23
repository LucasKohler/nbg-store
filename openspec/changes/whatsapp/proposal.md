# whatsapp
Trilha: Completa
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
## Contrato
Problema: a loja promete rastreio e atendimento pelo WhatsApp e hoje faz tudo à mão. O Lucas quer isso automático, com o menor custo possível, e pediu para construir antes de o chip existir.
O contrato completo está em `docs/whatsapp/contrato.md`; o motivo de cada escolha, em `docs/whatsapp/plano.md`. Os cenários são os 27 de "Testes de aceite" do contrato, mais:
28. WHEN faltam segredos ou ids THEN o ciclo não chama ninguém, não grava cursor e não conta erro; as entradas recusam tudo.
29. WHEN dois ciclos rodam ao mesmo tempo THEN a Meta recebe o aviso uma vez só.
30. WHEN a Nuvemshop responde 404 "Last page is 0" THEN o ciclo trata como lista vazia.
Fora de escopo: cupom, resposta automática a dúvidas, avisos de Shopee e TikTok Shop, textos do tema, criar contas, comprar o chip, aprovar modelos na Meta.
Risco e como desfazer: o serviço nasce parado (sem segredos não faz nada) e em modo `cartao`, que não escreve para cliente nenhum. `git revert` tira o código; desligar o Worker no painel da Cloudflare para o robô na hora.
Dependências novas: nenhuma
Migração: banco D1 novo e vazio, só deste serviço, com as tabelas `avisos`, `conversas`, `preferencias`, `recebidas` e `estado`. Nenhum dado existente muda.
Fatias: três tarefas em sequência na mesma branch e um PR só, porque todas mexem no ciclo, no banco e no `index.ts`, e nada disso funciona sozinho antes da publicação.
## Notas técnicas
Módulos em `whatsapp/src/`: `tipos`, `config`, `horario`, `telefone`, `banco`, `nuvemshop`, `telegram`, `meta`, `textos`, `avisos` (regra pura), `cartao`, `ciclo`, `resumo`, `webhook-telegram`, `webhook-meta`, `marketing`, `index`.
Tudo recebe um `Contexto` (`config`, `banco`, `buscar`, `agora`), para os testes trocarem rede e relógio.
