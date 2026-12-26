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

### Requirement: Frete da loja separado do frete do cliente
O painel MUST mostrar como frete da loja só o custo do envio menos o que o cliente pagou, sem mudar o lucro.

#### Scenario: Cliente pagou parte do envio
- **WHEN** um pedido tem R$ 25,00 de custo do envio e o cliente pagou R$ 20,00
- **THEN** a Visão geral e o Financeiro contam R$ 5,00 de frete da loja, o pedido aberto mostra os dois valores, e a soma das linhas continua igual ao lucro

#### Scenario: Frete por região e estado
- **WHEN** alguém abre a tela Frete
- **THEN** vê o frete total, o que o cliente pagou e o que a loja pagou, no período, por região, por estado e por mês, só com pedidos do site

#### Scenario: Pedido sem o dado do frete
- **WHEN** falta o custo do envio ou o frete pago pelo cliente
- **THEN** o pedido fica fora das somas de frete, e a tela informa quantos faltam

### Requirement: Tamanhos por tipo de peça
A tela Produtos MUST mostrar a porcentagem de unidades compradas de cada tamanho dentro de cada tipo de peça, seguindo os filtros da tela.

#### Scenario: Variação escrita de jeitos diferentes
- **WHEN** o site informa "G / Preto / costas" e a Shopee informa "Ciclope,G"
- **THEN** as duas unidades contam como tamanho G

#### Scenario: Peça sem tipo ou sem tamanho
- **WHEN** a peça não tem tipo, é de outro tipo ou não informa tamanho
- **THEN** ela fica fora das porcentagens, e a tela informa quantas ficaram fora

### Requirement: Período e datas
O filtro de período MUST oferecer este ano e os últimos 12 meses, e os campos de data MUST usar dia/mês/ano em qualquer idioma do navegador.

#### Scenario: Data que não existe
- **WHEN** alguém digita 31/02/2026
- **THEN** o campo é apontado, e o período não muda

#### Scenario: Comparação sem histórico
- **WHEN** o período anterior começa antes do primeiro mês com pedidos no painel
- **THEN** a tela informa que não há período anterior para comparar

### Requirement: Previsão dos pedidos que não chegaram
A Visão geral MUST mostrar o faturamento e o líquido dos pedidos pagos que faltam enviar e dos que estão a caminho do cliente, sem depender do período escolhido.

#### Scenario: Pedido entregue, cancelado ou devolvido
- **WHEN** a loja marca o pedido como entregue, ou ele é cancelado ou devolvido
- **THEN** ele sai da previsão na leitura seguinte

#### Scenario: Entrega nunca marcada
- **WHEN** um pedido foi enviado há mais de 30 dias e a loja não marcou a entrega
- **THEN** ele conta como entregue e fica fora da previsão

#### Scenario: Pedido sem dado
- **WHEN** falta um dado da conta
- **THEN** o pedido fica fora do líquido, e também do faturamento se faltar o frete pago pelo cliente ou o valor do estorno, e a tela diz quantos são

#### Scenario: Não dá para saber se chegou
- **WHEN** o canal não informou se o pedido enviado chegou, ou ele foi cancelado depois do envio sem estorno
- **THEN** ele fica fora da previsão, e a tela diz quantos são
