# WhatsApp da NBG Store: plano de custo mínimo

Atualizado em 23/12/2026. O chip da marca será comprado hoje, então o plano vai direto para o envio automático. Contrato técnico em [contrato.md](contrato.md).

## A ideia

- **Um número só, o novo**, na API oficial da Meta.
- **Avisos automáticos** de pedido, enviados por um serviço próprio e gratuito, que consulta a Nuvemshop a cada 5 minutos.
- **Atendimento pelo Telegram, no lugar do Chatwoot.** Cada cliente que escreve vira um tópico em um grupo privado do Lucas e do sócio. Quem responde no tópico responde ao cliente no WhatsApp. Funciona no celular e no computador, com notificação e histórico para os dois.
- **Enquanto a Meta não libera o número**, os avisos saem com um toque: o robô manda no Telegram um cartão com botão que abre o WhatsApp atual da loja e a mensagem pronta. O cartão continua depois, como reserva para quando um envio falhar.

**Atenção:** número registrado na API **não funciona no aplicativo do WhatsApp**. É por isso que o atendimento passa pelo Telegram.

## Custos por mês

| | Plano original | Agora |
|---|---|---|
| Hospedagem do serviço | R$ 0 | R$ 0 |
| Atendimento | Chatwoot: ~R$ 196 na nuvem, ou um servidor | R$ 0 |
| Avisos de pedido, 30 / 150 pedidos | ~R$ 3 / ~R$ 17 | ~R$ 2 a R$ 3 / ~R$ 10 a R$ 16 |
| Avaliação, 30 / 150 pedidos | com cupom, marketing | ~R$ 1 / ~R$ 5, se aprovada como utilidade |
| Lembrete de carrinho | R$ 0,32 cada | R$ 0,32 cada, com **teto de R$ 30 por mês** |
| Chip | Recarga | Recarga mínima para a linha não ser cancelada |

Conta de 2 a 3 avisos por pedido, a R$ 0,035. O teto do carrinho permite cerca de 93 lembretes; com margem estimada de R$ 31 por oversized avulsa, **uma venda extra paga o teto inteiro**. Respostas da equipe são grátis até 1.000 por mês. A tarifa veio do plano original e bate com fonte de mercado; falta conferir na tabela da Meta.

### Simulação sem cupom

| | 30 pedidos | 150 pedidos | 150 pedidos com o teto de R$ 30 |
|---|---|---|---|
| Lembretes de carrinho | 39: R$ 12,50 | 194: R$ 62,40 | 93: R$ 30 |
| Avaliações, como utilidade | R$ 1 | R$ 5,30 | R$ 5,30 |
| Avisos de pedido | R$ 2 a R$ 3 | R$ 10 a R$ 16 | R$ 10 a R$ 16 |
| **Total** | **~R$ 16** | **~R$ 78 a R$ 84** | **~R$ 46 a R$ 51** |
| Vendas extras para pagar tudo | 1 | 3 | 2 |

O número de carrinhos é estimativa, derivada do custo do plano original; o real está em Vendas > Carrinhos abandonados. Sem teto e com a avaliação classificada como marketing, os totais sobem para ~R$ 25 e ~R$ 121 a R$ 127. A recarga do chip fica fora da conta.

## O que é enviado

| Aviso | Quando |
|---|---|
| **Despachado com rastreio** | O código aparece no pedido |
| **Saiu com motoboy** (Lalamove RJ) | O pedido é despachado por esse frete |
| **Pronto para retirar** em Nova Iguaçu | O pedido é marcado como pronto |
| **Pix pendente** | 30 min após o pedido, se ainda for válido |
| **Lembrete de carrinho** | Quando o carrinho abandonado aparece na Nuvemshop, até 6 h depois. Uma vez por carrinho, sem cupom |
| **Pedido de avaliação** | 5 dias após a entrega. Uma vez por pedido, sem cupom |
| **Alerta interno** | Pago há mais de 7 dias sem despacho. Só para a equipe |

Ficam no e-mail nativo, que é grátis: pedido recebido, pagamento aprovado, cancelamento e o e-mail de carrinho abandonado.

**Sem cupom em nenhuma mensagem**, por decisão do Lucas em 23/12/2026.

### Carrinho

- Sai por padrão para quem deixou telefone e e-mail; o cliente sai pelo próprio WhatsApp (decisão do Lucas, 29/12/2026). A política do WhatsApp pede aceite para mensagem de venda, por isso a finalização da compra deve trazer um aviso sobre o WhatsApp.
- Sai entre 8h e 21h, e no máximo uma mensagem de venda por cliente a cada 48 h.
- Traz o botão *Não quero mais ofertas*. Responder `SAIR` tem o mesmo efeito.
- Não sai se a pessoa já comprou.

### Avaliação

- Pergunta sobre aquele pedido, sem oferta. Assim a Meta pode aprovar como utilidade, a R$ 0,035. Se ela classificar como marketing, custa R$ 0,32, entra no mesmo teto e passa a exigir o aceite de ofertas.
- A resposta chega no Telegram. Com autorização do cliente, texto e foto podem ir para o site e o Instagram.
- Não sai para quem a equipe marcou com problema ou troca.

### Medição

O resumo de segunda-feira traz lembretes enviados, carrinhos que viraram pedido em até 3 dias, valor dessas vendas e gasto. Parte dessas pessoas compraria de qualquer jeito, então o número é um teto do retorno. Rever o limite de R$ 30 após 30 dias.

## Checklist

### Hoje: o chip

- [ ] Comprar de preferência no nome da empresa. Pré-pago serve.
- [ ] Colocar em um celular e confirmar que **recebe SMS e ligação**.
- [ ] **Não instalar nem abrir o WhatsApp com esse número.**
- [ ] De outro celular, ver se o número já aparece no WhatsApp. Linhas são recicladas; se já houver conta, a Meta recusa o cadastro. Nesse caso, trocar o chip é o mais simples.
- [ ] Perguntar à operadora o prazo de recarga para não perder a linha. Perder o número é perder o canal.

### Hoje ou amanhã: Meta

- [ ] Criar o portfólio no Meta Business com os dados da empresa. A verificação do CNPJ pode andar em paralelo: sem ela, o limite é de 250 clientes por dia.
- [ ] Criar um app com WhatsApp. Ele vem com um número de teste, que já permite testar o serviço.
- [ ] Adicionar o número novo, confirmar o código por SMS, definir o nome de exibição **NBG Store** e o PIN de duas etapas. Guardar o PIN em um cofre de senhas.
- [ ] Cadastrar a forma de pagamento (dono).
- [ ] Enviar os 6 modelos do contrato para aprovação. A análise leva até 24 h. Conferir em que categoria a avaliação foi aprovada.
- [ ] Gerar um token de usuário do sistema e guardá-lo no cofre da hospedagem.

### Em paralelo: Nuvemshop e contas grátis

- [ ] Configurações > Opções de checkout > Dados do cliente: marcar **Pedir telefone de contato**. Vem desligado, e sem telefone não há aviso.
- [ ] Configurações > Meios de pagamento > Nuvem Pago > QR Code do Pix: anotar a validade. Sugestão: 2 horas ou mais.
- [ ] Configurações > Mensagens automáticas: e-mails ligados, inclusive carrinho abandonado; WhatsApp desligado. **Não conectar o número novo ali.**
- [ ] Aplicativos > Aplicativos sob medida > **Criar aplicativo sob medida**, só com **Ler** em Pedidos, Clientes e Envio – ordens de entrega. Clientes informa quem aceitou ofertas. O token aparece **uma única vez**: vai direto para o cofre, nunca para o chat nem para o Git.
- [ ] Anotar o nome exato do frete Lalamove.
- [ ] Conta grátis na Cloudflare.
- [ ] Bot do Telegram (BotFather) e um grupo **privado** com tópicos ligados, só com o Lucas e o sócio. O bot entra como administrador. Verificação em duas etapas nas duas contas.

### Construção

Nada aqui espera o chip.

1. Leitura dos pedidos e alerta de 7 dias no Telegram. O primeiro passo é testar uma chamada à Nuvemshop a partir da Cloudflare; se for recusada, usar o Supabase, também grátis.
2. Cartões com um toque. **A loja já passa a avisar clientes, pelo número atual.**
3. Envio pela Meta, testado com o número de teste.
4. Atendimento pelo Telegram, testado com o número de teste.
5. Lembrete de carrinho e pedido de avaliação.

### Virada para o número novo

Pré-requisito: número verificado, modelos aprovados e as partes 1 a 4 testadas.

- [ ] Trocar o número de teste pelo novo nas configurações.
- [ ] Teste completo com os celulares do Lucas e do sócio: receber um aviso, responder, ser respondido, mandar foto.
- [ ] Ligar só o aviso de rastreio por 2 dias. Depois, os outros três avisos de pedido.
- [ ] Após 7 dias sem problema, ligar a avaliação e, em seguida, o carrinho.
- [ ] Após 7 dias sem problema, trocar o número em Configurações > Botão do WhatsApp.
- [ ] Manter o número atual ativo por algumas semanas, com mensagem de ausência apontando para o novo.

**Para voltar atrás:** `ENTREGA=cartao`. Os avisos voltam a sair com um toque.

## Quando rever

- **Chatwoot:** se o Telegram ficar confuso, por exemplo com mais gente atendendo.
- **Teto do carrinho e uso de cupom:** com os números dos primeiros 30 dias.

## Limites aceitos

- **Janela de 24 h.** A equipe só responde livremente até 24 h depois da última mensagem do cliente. É regra da Meta e valeria também no Chatwoot. O robô avisa quando a janela fechou.
- **Dados no Telegram.** Conversas e telefones passam pelo grupo. Por isso ele é privado e com poucas pessoas; cite isso na política de privacidade.
- **Consentimento.** O cliente deve saber que o telefone será usado para avisos do pedido. Quem pedir para parar deve ser atendido.

## Fontes

- Nuvemshop: [aplicativos sob medida](https://nuvemshop.dev/custom-apps/getting-started), [lista de IPs](https://nuvemshop.dev/api/guides/ip-allowlist), [pedidos](https://nuvemshop.dev/api/resources/2026-11/order), [envio manual do carrinho](https://atendimento.nuvemshop.com.br/pt_BR/carrinhos-abandonados/como-enviar-o-link-de-recuperacao-do-carrinho-abandonado-para-o-cliente-manualmente), [telefone no checkout](https://atendimento.nuvemshop.com.br/pt_BR/12311-opcoes-de-checkout/como-pedir-o-telefone-de-contato-na-pagina-de-finalizacao-da-compra), [validade do Pix](https://atendimento.nuvemshop.com.br/pt_BR/formas-de-pagamento-e-parcelamento/como-ativar-e-usar-o-pix-no-nuvem-pago)
- WhatsApp: [números](https://developers.facebook.com/docs/whatsapp/cloud-api/phone-numbers), [preços](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), [conversa em um clique](https://faq.whatsapp.com/5913398998672934), [política](https://whatsappbusiness.com/pt-br/policy/)
- [Limites da Cloudflare](https://developers.cloudflare.com/workers/platform/limits/), [Telegram Bot API](https://core.telegram.org/bots/api), [preços do Chatwoot](https://www.chatwoot.com/pricing)
