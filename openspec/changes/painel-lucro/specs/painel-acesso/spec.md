# Spec Delta

## Purpose
Garante que só pessoas autorizadas vejam ou mudem os dados do painel e que as leituras rodem dentro dos limites da Cloudflare sem perder nem repetir dados.

## ADDED Requirements

### Requirement: Entrada só com identidade válida
O painel MUST recusar toda requisição, inclusive de arquivos das telas, sem identidade do Cloudflare Access com assinatura, emissor, público e validade corretos.

#### Scenario: Sem identidade
- **WHEN** chega uma requisição sem a identidade do Access
- **THEN** a resposta é `403` e nenhum dado aparece

#### Scenario: Identidade falsa, vencida ou de outro aplicativo
- **WHEN** a assinatura não confere, o prazo passou, ou o emissor ou o público é outro
- **THEN** a resposta é `403`

#### Scenario: Access não configurado
- **WHEN** faltam os dados do Access na configuração
- **THEN** todas as requisições recebem `403`

#### Scenario: Pessoa autorizada
- **WHEN** a identidade é válida
- **THEN** a tela ou o dado pedido é entregue

### Requirement: Gravação protegida e identificada
Toda gravação MUST vir da origem do próprio painel e registrar o e-mail de quem fez.

#### Scenario: Outra origem
- **WHEN** uma gravação chega com origem ausente ou diferente da do painel
- **THEN** a resposta é `403` e nada é gravado

#### Scenario: Autor registrado
- **WHEN** uma pessoa autorizada grava um custo
- **THEN** o e-mail da identidade fica registrado, mesmo que o corpo da requisição informe outro

### Requirement: Uma leitura por vez, sem perda
O painel MUST executar uma tarefa de cada vez e avançar o cursor somente depois de gravar os dados. Cada execução agendada MUST seguir pela fila enquanto houver tarefa na hora, sem começar nenhuma depois de cinco minutos.

#### Scenario: Leitura em várias partes
- **WHEN** uma fonte ainda tem partes a ler e a execução tem menos de cinco minutos
- **THEN** a próxima parte é lida na mesma execução, alternando com as outras fontes que estão na hora

#### Scenario: Falha isolada
- **WHEN** a leitura de uma fonte falha
- **THEN** o cursor dela não avança, ela só tenta de novo na execução seguinte, e as outras fontes continuam

#### Scenario: Ciclos simultâneos
- **WHEN** dois ciclos começam juntos
- **THEN** a mesma tarefa roda uma vez só

#### Scenario: Execução interrompida
- **WHEN** uma execução para no meio
- **THEN** a tarefa volta a ficar disponível em até 15 minutos

#### Scenario: Fonte sem configuração
- **WHEN** falta o segredo ou o identificador de uma fonte
- **THEN** ela aparece como não configurada, sem chamada externa e sem contar falha

### Requirement: Aviso de leitura parada
O painel MUST avisar no Telegram, uma única vez por parada, após três falhas seguidas da mesma fonte.

#### Scenario: Terceira e quarta falhas
- **WHEN** a mesma fonte falha pela terceira vez seguida e depois pela quarta
- **THEN** sai um aviso só, com o nome da fonte e sem dados de cliente

#### Scenario: Nova parada
- **WHEN** a fonte volta a funcionar e depois falha três vezes seguidas
- **THEN** sai um novo aviso

### Requirement: Segredos e dados pessoais fora do alcance
O painel MUST NOT expor segredos nem gravar nome, telefone, e-mail, endereço ou documento de cliente no banco, em log ou em aviso.

#### Scenario: Erro externo com dado sensível
- **WHEN** uma fonte devolve erro contendo token ou dado de cliente
- **THEN** o banco, o log, a tela e o aviso guardam só a fonte e o código do erro

#### Scenario: Tokens das redes
- **WHEN** o painel lê uma rede com um token
- **THEN** o token fica só nos segredos do serviço e não aparece em nenhuma tabela
