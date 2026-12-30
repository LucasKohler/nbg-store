# Spec Delta

## Purpose
Mostra de onde vêm as vendas do site, sem guardar quem é o cliente.

## ADDED Requirements

### Requirement: Cliente sem identificação
O painel MUST reconhecer o mesmo cliente por um código calculado com a senha interna a partir do CPF ou, na falta dele, do e-mail. O painel MUST NOT gravar nem mostrar nome, documento, e-mail, telefone ou endereço, e o código MUST NOT sair do servidor.

#### Scenario: Pedido com dados pessoais
- **WHEN** a loja devolve um pedido com nome, CPF, e-mail, telefone e endereço
- **THEN** nenhum desses valores aparece no banco, no log ou na resposta das telas, e o pedido guarda só o código e a sigla do estado

#### Scenario: Mesmo CPF escrito de outro jeito
- **WHEN** um pedido traz o CPF com pontos e outro traz só os números
- **THEN** os dois recebem o mesmo código

#### Scenario: Sem documento e sem e-mail
- **WHEN** o pedido não traz CPF nem e-mail, ou a senha interna não está configurada
- **THEN** o pedido conta como "sem dado", e não como cliente novo

### Requirement: Cliente novo ou que voltou
O pedido MUST contar como cliente novo quando é a primeira compra paga daquele cliente no site, e como cliente que voltou nas seguintes. A primeira compra MUST considerar todo o histórico da loja.

#### Scenario: Compra antiga fora do painel
- **WHEN** o cliente comprou em 2025, antes dos pedidos que o painel guarda, e compra de novo em dezembro de 2026
- **THEN** o pedido de dezembro conta como cliente que voltou, e o de 2025 não entra nas vendas nem no lucro

#### Scenario: Primeiro pedido não pago
- **WHEN** o primeiro pedido do cliente não foi pago e o segundo foi
- **THEN** o segundo conta como cliente novo

#### Scenario: Primeira compra cancelada depois
- **WHEN** a primeira compra do cliente é cancelada antes do envio, e ele já tinha comprado de novo
- **THEN** a compra que ficou passa a contar como cliente novo

#### Scenario: Histórico ainda sendo lido
- **WHEN** a leitura do histórico não terminou
- **THEN** o cartão avisa que os números de clientes ainda estão sendo preparados, em vez de mostrar uma conta incompleta

### Requirement: Resultado por cupom
A tela Vendas MUST mostrar, para cada cupom usado no período, os pedidos, as vendas, o desconto dado e o lucro, e comparar com os pedidos sem cupom.

#### Scenario: Cupom usado
- **WHEN** dois pedidos do período usaram o cupom `GEEK10`, com R$ 10,00 e R$ 12,00 de desconto
- **THEN** a linha `GEEK10` mostra 2 pedidos e R$ 22,00 de desconto, sem descontar esse valor outra vez das vendas ou do lucro

#### Scenario: Ajuste interno da loja
- **WHEN** o desconto vem de uma edição do pedido, com código que começa por `EDIT-ORDER-`
- **THEN** ele não aparece como cupom

#### Scenario: Pedido sem lucro
- **WHEN** um pedido com cupom está sem lucro por falta de dado
- **THEN** ele conta nos pedidos, fica fora do lucro, e a linha informa quantos ficaram de fora

### Requirement: Resultado por estado
A tela Vendas MUST mostrar pedidos, vendas e lucro por estado, do que mais vendeu para o que menos vendeu.

#### Scenario: Estado da entrega
- **WHEN** a entrega é no Paraná e a cobrança em São Paulo
- **THEN** o pedido conta para o PR

#### Scenario: Entrega sem estado
- **WHEN** o envio não informa o estado
- **THEN** vale o estado da cobrança e, sem ele, o pedido aparece em "Sem estado"

### Requirement: Só pedidos do site
Os três cartões MUST usar só pedidos do site, e as somas de cada cartão MUST bater com o total do site no período.

#### Scenario: Outro canal escolhido
- **WHEN** o filtro está em Shopee ou TikTok Shop
- **THEN** a tela informa que esses dados só existem para o site
