# whatsapp

## Onda 1
- [x] 1.1 [worker] Pedidos, avisos, alerta de 48 h, cartões, **Enviei** e resumo das 9h (cenários 1 a 11, 14, 28 e 30). ALVOS: `whatsapp/`. VALIDADOR: `npm test`. DEPENDE DE: nada

## Onda 2
- [x] 2.1 [worker] Envio pela Meta, status e atendimento por tópicos (cenários 12 a 20 e 29). ALVOS: `whatsapp/`. VALIDADOR: `npm test`. DEPENDE DE: 1.1

## Onda 3
- [x] 3.1 [worker] Testes de carrinho, avaliação, saída, teto e medição (cenários 21 a 27). ALVOS: `whatsapp/test/`. VALIDADOR: `npm test`. DEPENDE DE: 2.1
- [x] 3.2 [worker] Carrinho, avaliação, saída, teto e medição, sem alterar os testes de 3.1. ALVOS: `whatsapp/src/`. VALIDADOR: `npm test`. DEPENDE DE: 3.1
- [x] 3.3 [worker] Formato real da Nuvemshop: campos, origem `mobile`, datas do envio e da entrega. ALVOS: `whatsapp/src/`, `whatsapp/test/formato-real.test.ts`, `whatsapp/test/marketing.test.ts`. VALIDADOR: `npm test`. DEPENDE DE: 3.2

Próximo passo: a mesma sessão do Claude segue, por pedido direto do Lucas.
