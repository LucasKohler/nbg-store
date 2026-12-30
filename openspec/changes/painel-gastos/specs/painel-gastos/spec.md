# Spec Delta

## Purpose
Registra o que a loja gasta fora dos pedidos e mostra quanto sobrou de verdade no período.

## ADDED Requirements

### Requirement: Gasto fixo com vigência
O painel MUST guardar cada gasto fixo com nome, valor e mês inicial, sem apagar os registros anteriores. Em cada mês vale o registro mais recente daquele nome, sem diferenciar maiúsculas nem espaços nas pontas.

#### Scenario: Valor trocado
- **WHEN** "Plano da loja" custa R$ 164,00 desde outubro e R$ 200,00 é gravado a partir de dezembro
- **THEN** novembro continua com R$ 164,00, dezembro passa a R$ 200,00, e o histórico mostra os dois, com data e autor

#### Scenario: Gasto encerrado
- **WHEN** o valor zero é gravado a partir de um mês
- **THEN** o gasto não entra daquele mês em diante, e os meses anteriores não mudam

#### Scenario: Envio inválido
- **WHEN** o nome está vazio, o valor é negativo ou ilegível, ou o mês não existe
- **THEN** nada é gravado, e a tela aponta o campo

### Requirement: Anúncio por plataforma e datas
O painel MUST guardar o gasto com anúncios por plataforma, data inicial, data final e valor total. As duas datas MUST ficar no mesmo mês e não podem passar de hoje.

#### Scenario: Lançamento
- **WHEN** alguém lança R$ 500,00 na Meta de 01/12 a 24/12
- **THEN** o valor aparece na lista de dezembro com plataforma, datas e autor

#### Scenario: Datas repetidas
- **WHEN** já existe um lançamento da mesma plataforma que cobre algum daqueles dias
- **THEN** o envio é recusado, nada é gravado, e a mensagem diz qual lançamento já existe

#### Scenario: Lançamento apagado
- **WHEN** alguém apaga um lançamento
- **THEN** ele sai das contas, o registro de quem apagou fica no banco, e a tela oferece desfazer

### Requirement: Gasto proporcional ao período
Cada gasto MUST ser dividido por igual entre os dias que cobre, e um período soma só os seus dias. As partes de um gasto MUST somar o valor cheio, sem sobra de centavos.

#### Scenario: Mês pela metade
- **WHEN** o gasto fixo é de R$ 310,00 e o período vai de 1 a 24 de dezembro
- **THEN** entram R$ 240,00, e a tela informa "24 de 31 dias"

#### Scenario: Partes somam o todo
- **WHEN** um gasto de R$ 100,00 é visto em três períodos seguidos que cobrem o mês inteiro
- **THEN** a soma dos três é R$ 100,00

### Requirement: Lucro final honesto
O lucro final MUST ser o lucro dos pedidos menos anúncios e gastos fixos, e as linhas do demonstrativo MUST somar o valor mostrado.

#### Scenario: Conta completa
- **WHEN** o período tem lucro dos pedidos de R$ 1.000,00, anúncios de R$ 200,00 e gastos fixos de R$ 300,00
- **THEN** o lucro final é R$ 500,00 na Visão geral, no Financeiro e na planilha

#### Scenario: Gastos ainda não cadastrados
- **WHEN** algum mês do período não tem nenhum gasto fixo cadastrado
- **THEN** a tela mostra o lucro dos pedidos, não mostra lucro final e leva ao cadastro

#### Scenario: Período anterior sem gastos
- **WHEN** só o período atual tem gastos cadastrados
- **THEN** o lucro final aparece sem comparação

#### Scenario: Sem anúncio lançado
- **WHEN** há gastos fixos e nenhum anúncio no período
- **THEN** o lucro final aparece, e a linha de anúncios diz "nenhum lançado"

#### Scenario: Filtro de canal
- **WHEN** a pessoa filtra por um canal
- **THEN** a tela mostra só o lucro dos pedidos e explica que os gastos são da loja inteira

#### Scenario: Gráfico por mês
- **WHEN** ao menos um mês do gráfico tem lucro final
- **THEN** o gráfico mostra só lucro final, e o mês sem gastos aparece sem valor, com o motivo

### Requirement: Telas de gastos no celular
A tela de gastos MUST funcionar em 360 pixels de largura e por teclado.

#### Scenario: Tela estreita
- **WHEN** a tela de gastos abre com 360 pixels
- **THEN** a página não desliza de lado
