# Spec Delta

## Purpose
Traz pedidos e produtos da Nuvemshop para o painel, sem repetir, sem perder alterações e sem guardar dados pessoais dos clientes.

## ADDED Requirements

### Requirement: Pedidos lidos sem repetir nem perder
O painel MUST ler pedidos novos e alterados a cada hora, em páginas, e atualizar o pedido existente.

#### Scenario: Página repetida
- **WHEN** a mesma página é lida duas vezes
- **THEN** nenhum pedido ou item se duplica, e o lucro não muda

#### Scenario: Pedido alterado
- **WHEN** um pedido já lido é cancelado, enviado ou estornado
- **THEN** a leitura seguinte atualiza a situação e o lucro

#### Scenario: Alteração durante a leitura
- **WHEN** um pedido muda enquanto as páginas são lidas
- **THEN** ele é lido na mesma rodada ou na seguinte

#### Scenario: Sem pedidos
- **WHEN** a loja responde 404 com "Last page is 0"
- **THEN** a leitura termina com lista vazia e sem falha

#### Scenario: Limite da loja
- **WHEN** a loja responde 429
- **THEN** a leitura para e tenta no ciclo seguinte, a partir da mesma página

### Requirement: Valores traduzidos com exatidão
A receita MUST ser o total do pedido menos o frete cobrado do cliente. Textos e números MUST ser convertidos em centavos sem erro de arredondamento.

#### Scenario: Formatos misturados
- **WHEN** o total vem como `"109.90"` e o frete do cliente como `20`
- **THEN** a receita é R$ 89,90

#### Scenario: Desconto dividido entre itens
- **WHEN** um desconto do pedido não divide exatamente entre os itens
- **THEN** a soma dos itens é igual à receita, no centavo

#### Scenario: Taxas da transação
- **WHEN** a transação paga traz cobranças do lojista
- **THEN** a soma delas é a taxa confirmada; tentativas recusadas não entram

#### Scenario: Pedido ainda não pago
- **WHEN** o pagamento está pendente
- **THEN** o pedido não entra em vendas nem em lucro

#### Scenario: Formato inesperado
- **WHEN** falta um campo obrigatório ou o valor não é um número válido
- **THEN** a página falha inteira, sem gravação parcial

### Requirement: Peças classificadas pelo produto da loja
O painel MUST ler os produtos uma vez por dia e definir o tipo pelo nome e pelo endereço do produto.

#### Scenario: Lista de preços real
- **WHEN** os 338 itens da lista de preços (`referencias/precos.csv`) são classificados
- **THEN** todos recebem o tipo que está na lista, inclusive "Ovesized Scorpion" e "Samurai Shishio - Samurai X"

#### Scenario: Produto fora do padrão
- **WHEN** o nome não indica uma camiseta conhecida
- **THEN** a peça fica sem tipo e aparece para ajuste

#### Scenario: Tipo corrigido à mão
- **WHEN** alguém corrige o tipo e os produtos são lidos de novo
- **THEN** a correção permanece

#### Scenario: Produto apagado da loja
- **WHEN** um pedido traz um produto que não existe mais
- **THEN** a peça é criada com o nome que está no pedido

### Requirement: Dados do cliente descartados
A leitura MUST pedir só os campos necessários e descartar qualquer dado pessoal antes de gravar.

#### Scenario: Resposta com dados pessoais
- **WHEN** a resposta traz nome, telefone, e-mail, endereço e CPF
- **THEN** nenhum desses valores aparece no banco nem no log
