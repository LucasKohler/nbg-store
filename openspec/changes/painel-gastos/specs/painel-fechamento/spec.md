# Spec Delta

## Purpose
Guarda o resultado conferido de cada mês, para ele não mudar sem ninguém perceber.

## ADDED Requirements

### Requirement: Conferência antes de fechar
A tela Fechar mês MUST listar o que falta e o que está certo no mês: pedidos sem lucro, gastos fixos, anúncios e o último envio de cada canal importado que já foi usado.

#### Scenario: Mês com pendência
- **WHEN** o mês tem 5 pedidos sem frete
- **THEN** a tela mostra a pendência com o atalho para completar, avisa que eles ficam fora do lucro e permite fechar mesmo assim

#### Scenario: Anúncio não lançado
- **WHEN** não há anúncio lançado no mês
- **THEN** a tela pede atenção para isso, sem impedir o fechamento

### Requirement: Fechamento do que foi conferido
O fechamento MUST guardar os totais, as linhas do demonstrativo, os gastos, a data e o autor. Um mês MUST ter no máximo um fechamento em vigor.

#### Scenario: Mês fechado
- **WHEN** alguém confere e fecha novembro
- **THEN** a Visão geral, o Financeiro, a planilha e o gráfico mostram os números guardados quando o período é novembro inteiro, com todos os canais

#### Scenario: Mês em andamento
- **WHEN** alguém tenta fechar um mês que ainda não acabou
- **THEN** nada é gravado, e a tela diz a partir de quando dá para fechar

#### Scenario: Leitura atrasada
- **WHEN** a última leitura dos pedidos da loja é anterior ao fim do mês
- **THEN** o fechamento é recusado, porque pode faltar pedido

#### Scenario: Sem gastos fixos
- **WHEN** o mês não tem nenhum gasto fixo cadastrado
- **THEN** o fechamento é recusado, e a tela leva ao cadastro

#### Scenario: Número mudou durante a conferência
- **WHEN** o lucro final muda entre a conferência e o clique em fechar
- **THEN** nada é gravado, e a tela pede para conferir de novo

#### Scenario: Dois fechamentos ao mesmo tempo
- **WHEN** o mês já foi fechado em outra janela
- **THEN** o segundo envio é recusado, e fica um fechamento só

### Requirement: Mudança depois do fechamento
O painel MUST manter o número guardado e avisar quando a conta atual do mês for diferente.

#### Scenario: Estorno tardio
- **WHEN** um pedido de um mês fechado é estornado
- **THEN** o lucro guardado não muda, e a tela mostra a diferença e a opção de reabrir

#### Scenario: Reabertura
- **WHEN** alguém reabre o mês
- **THEN** as telas voltam a mostrar a conta atual, e o fechamento anterior fica no banco com quem reabriu e quando
