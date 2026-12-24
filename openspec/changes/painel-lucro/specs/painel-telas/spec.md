# Spec Delta

## Purpose
Mostra vendas e lucro de forma conferível e permite cadastrar os custos e as taxas que alimentam a conta.

## ADDED Requirements

### Requirement: Resumo honesto
A tela Hoje MUST mostrar vendas, lucro e margem de hoje, 7 dias e mês, no fuso de São Paulo, e separar os pedidos incompletos.

#### Scenario: Período com pedido incompleto
- **WHEN** há dois pedidos completos e um incompleto
- **THEN** as vendas somam os três, o lucro soma os dois, a margem usa só a receita dos dois, e a tela informa um incompleto com o motivo

#### Scenario: Período sem vendas
- **WHEN** não há vendas no período
- **THEN** vendas e lucro são R$ 0,00 e a margem aparece como "sem dado"

#### Scenario: Leitura atrasada
- **WHEN** uma fonte está há mais de 24 horas sem leitura
- **THEN** a tela mostra a fonte e o horário da última leitura

### Requirement: Pedido aberto linha a linha
A tela Pedidos MUST mostrar todas as parcelas da conta, e a soma delas MUST ser o lucro exibido.

#### Scenario: Conta visível
- **WHEN** alguém abre um pedido completo
- **THEN** vê receita, frete, cada taxa com sua origem, peças, embalagem, imposto e lucro, e a soma fecha no centavo

### Requirement: Resultado por peça
A tela Produtos MUST dividir entre os itens, na proporção da receita, os valores que são do pedido inteiro, sem sobra de centavos.

#### Scenario: Pedido com duas peças diferentes
- **WHEN** um pedido completo tem duas peças
- **THEN** a soma do lucro das duas é igual ao lucro do pedido

#### Scenario: Filtro
- **WHEN** alguém filtra por tipo ou série
- **THEN** a lista e os totais mostram só as peças do filtro

### Requirement: Ajustes com histórico
O painel MUST guardar custos, embalagem, imposto e taxas como registros novos com vigência e autor, sem apagar os anteriores.

#### Scenario: Valor inválido
- **WHEN** o valor é negativo, vazio ou não numérico, ou a data não existe
- **THEN** nada é gravado, e a tela mostra o campo com erro

#### Scenario: Histórico
- **WHEN** um custo é alterado
- **THEN** a tela mostra o valor atual e os anteriores, com data e autor

#### Scenario: Frete digitado
- **WHEN** alguém digita o frete da loja em um pedido incompleto e a loja é lida de novo sem esse dado
- **THEN** o valor digitado permanece, e o lucro aparece

### Requirement: Uso no celular
As telas MUST funcionar em 360 pixels de largura e por teclado.

#### Scenario: Tela estreita
- **WHEN** qualquer tela é aberta com 360 pixels
- **THEN** a página não desliza de lado; tabelas largas deslizam dentro da própria área

#### Scenario: Texto vindo de fora
- **WHEN** o nome de um produto ou título de post contém código HTML
- **THEN** ele aparece como texto e não é executado
