# Spec Delta

## Purpose
Define como o lucro de cada pedido do site é calculado, com valores conferíveis no centavo e sem esconder dados que faltam.

## ADDED Requirements

### Requirement: Conta do lucro no centavo
O lucro MUST ser receita mais frete do cliente, menos taxas, custo das peças, uma embalagem, frete da loja e imposto. Os cálculos MUST usar centavos inteiros e arredondar cada taxa e o imposto uma vez, para o centavo mais próximo.

Nos cenários: tradicional custa R$ 35, oversized R$ 55, embalagem R$ 7,50, imposto 4%, Pix 0,99% e cartão em 1x 3,69% mais R$ 0,35.

#### Scenario: Oversized no cartão
- **WHEN** uma oversized é vendida por R$ 124,90, no cartão em 1x, com frete zero para os dois lados
- **THEN** a taxa é R$ 4,96, o imposto é R$ 5,00 e o lucro é R$ 52,44

#### Scenario: Tradicional no Pix
- **WHEN** uma tradicional é vendida por R$ 89,90, no Pix, com frete zero para os dois lados
- **THEN** a taxa é R$ 0,89, o imposto é R$ 3,60 e o lucro é R$ 42,91

#### Scenario: Pedido com frete
- **WHEN** a mesma venda tem R$ 20 de frete pago pelo cliente e R$ 18 pagos pela loja
- **THEN** a taxa é R$ 1,09, porque incide sobre R$ 109,90, e o lucro é R$ 44,71

#### Scenario: Duas peças
- **WHEN** um pedido no Pix tem duas tradicionais por R$ 161,82 no total, já com desconto, e frete zero
- **THEN** há uma embalagem só, a taxa é R$ 1,60, o imposto é R$ 6,47 e o lucro é R$ 76,25

### Requirement: Taxa estimada e confirmada
A taxa MUST começar estimada pela tabela vigente na data do pagamento e usar o valor informado pelo canal quando ele existir, mantendo a estimativa visível.

#### Scenario: Canal informa a taxa
- **WHEN** um pedido com taxa estimada em R$ 4,96 recebe taxa confirmada de R$ 5,10
- **THEN** o lucro usa R$ 5,10, e os dois valores continuam visíveis

#### Scenario: Canal não informa
- **WHEN** a transação não traz cobranças do lojista
- **THEN** a taxa continua estimada e não vira zero

### Requirement: Falta de dado deixa o pedido incompleto
O painel MUST deixar o pedido sem lucro e listar os motivos quando faltar custo de peça (próprio ou do tipo), embalagem, imposto, taxa da forma de pagamento, frete da loja, frete do cliente ou o valor de um estorno.

#### Scenario: Custo ausente
- **WHEN** uma peça não tem custo vigente
- **THEN** o pedido fica incompleto por custo e fora da soma do lucro

#### Scenario: Parcelamento sem taxa
- **WHEN** um pedido foi pago em 3 vezes, o canal não informou a taxa e não há tabela para 3 vezes
- **THEN** o pedido fica incompleto por taxa

#### Scenario: Frete desconhecido
- **WHEN** a loja não informa o frete pago e ninguém o digitou
- **THEN** o pedido fica incompleto por frete; frete zero informado não conta como ausente

### Requirement: Custos e taxas valem por data
O painel MUST usar o valor vigente na data do pagamento, no fuso de São Paulo, e preferir o custo da peça ao custo do tipo.

#### Scenario: Custo novo
- **WHEN** o custo de um tipo muda a partir de hoje
- **THEN** pedidos pagos antes mantêm o lucro

#### Scenario: Primeiro custo com data passada
- **WHEN** um custo é cadastrado com vigência anterior a pedidos incompletos
- **THEN** esses pedidos são recalculados sem nova leitura da loja

#### Scenario: Virada do dia
- **WHEN** um pedido é pago às 23h30 de 31 de janeiro em São Paulo
- **THEN** ele usa os valores de 31 de janeiro e entra em janeiro

#### Scenario: Exceção da peça
- **WHEN** existem custo do tipo e custo da peça vigentes
- **THEN** vale o custo da peça

### Requirement: Cancelamento e devolução
O painel MUST refletir cancelamentos e estornos, parciais ou totais.

#### Scenario: Cancelado antes do envio
- **WHEN** um pedido é cancelado sem ter sido enviado
- **THEN** receita, custos e lucro são zero

#### Scenario: Estorno total após o envio
- **WHEN** uma tradicional de R$ 89,90 no Pix, com R$ 18 de frete da loja, é estornada por inteiro após o envio
- **THEN** receita e imposto são zero, taxa, frete, peça e embalagem permanecem, e o resultado é −R$ 61,39

#### Scenario: Peça voltou para venda
- **WHEN** alguém marca que a peça desse pedido voltou
- **THEN** o custo da peça deixa de ser descontado, e o resultado é −R$ 26,39

#### Scenario: Só uma de duas unidades voltou
- **WHEN** uma linha tem duas unidades iguais e alguém marca que uma voltou
- **THEN** só o custo de uma unidade deixa de ser descontado

#### Scenario: Estorno parcial
- **WHEN** R$ 30 de uma oversized de R$ 124,90 no cartão em 1x, com frete zero, são estornados após o envio
- **THEN** a receita é R$ 94,90, o imposto é R$ 3,80 e o lucro é R$ 23,64
