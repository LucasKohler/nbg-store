# Spec Delta

## Purpose
Guarda a evolução diária dos posts do YouTube, do Instagram e do TikTok, para mostrar o que cresceu em cada período.

## ADDED Requirements

### Requirement: Registro diário por post
O painel MUST guardar um registro por post e por dia, com os totais informados pela rede.

#### Scenario: Leitura repetida no dia
- **WHEN** o mesmo post é lido duas vezes no mesmo dia
- **THEN** existe um registro só, com os números mais recentes

#### Scenario: Ganho entre dias
- **WHEN** um post tinha 1.000 views em um dia e 1.300 no seguinte
- **THEN** o ganho mostrado é 300, e não 2.300

#### Scenario: Primeiro registro
- **WHEN** só existe um registro do post
- **THEN** o total aparece, e o ganho aparece como "sem dado"

#### Scenario: Total diminuiu
- **WHEN** a rede corrige o total para menos
- **THEN** o ganho aparece negativo, sem ser escondido

### Requirement: Métrica ausente não é zero
O painel MUST diferenciar métrica não informada de métrica igual a zero.

#### Scenario: Curtidas ocultas
- **WHEN** a rede não informa as curtidas
- **THEN** a tela mostra "sem dado"

#### Scenario: Métrica recusada
- **WHEN** o Instagram recusa uma métrica para um tipo de post
- **THEN** as outras métricas são gravadas e a leitura continua

### Requirement: Economia de chamadas
O painel MUST ler diariamente os posts de até 90 dias e semanalmente os mais antigos.

#### Scenario: Post antigo
- **WHEN** um post de 100 dias foi lido ontem
- **THEN** ele não é lido hoje e volta a ser lido em até 7 dias

### Requirement: Token do Instagram renovado
O painel MUST renovar o token antes do vencimento e avisar se não conseguir.

#### Scenario: Token perto de vencer
- **WHEN** faltam 10 dias ou menos para o vencimento
- **THEN** o token novo é guardado antes da próxima leitura

#### Scenario: Renovação recusada
- **WHEN** a renovação falha
- **THEN** o token atual continua em uso e sai um aviso único no Telegram

### Requirement: Números do TikTok digitados
O painel MUST aceitar os números de um post do TikTok digitados junto com o link.

#### Scenario: Mesmo post em outra semana
- **WHEN** alguém digita novos números para um link já cadastrado
- **THEN** um novo registro é somado ao histórico do mesmo post

#### Scenario: Link inválido
- **WHEN** o link não é de um vídeo ou de uma publicação de fotos do TikTok
- **THEN** nada é gravado, e a tela explica o motivo
