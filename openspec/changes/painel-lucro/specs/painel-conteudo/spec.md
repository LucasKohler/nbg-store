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

### Requirement: Posts do período
A tela Conteúdo MUST mostrar os posts publicados no período, com o total da última leitura, e deixar os outros em "Todos os posts". O crescimento MUST aparecer separado, com o dia em que a medição começou.

#### Scenario: Post de outro ano
- **WHEN** o período é 2026 e a rede tem um post de 2020
- **THEN** o post não entra na lista nem nos totais, e aparece em "Todos os posts" com o ano na data

#### Scenario: Mais de 100 posts
- **WHEN** o período tem 118 posts de uma rede
- **THEN** a quantidade, as views e o engajamento contam os 118, e a lista mostra 100 e diz isso

#### Scenario: Só uma leitura
- **WHEN** a rede foi lida uma vez só
- **THEN** as views dos posts aparecem, e o crescimento diz que ainda não há duas leituras e desde quando mede

#### Scenario: Número que falta na última leitura
- **WHEN** a rede informou 1.300 views ontem e nenhuma hoje
- **THEN** o total do post e o da rede continuam com 1.300, o último número informado

#### Scenario: Post sem data de publicação
- **WHEN** um vídeo do TikTok foi digitado sem a data
- **THEN** ele fica em "Todos os posts", e a tela avisa quantos estão assim

### Requirement: Métrica ausente não é zero
O painel MUST diferenciar métrica não informada de métrica igual a zero.

#### Scenario: Curtidas ocultas
- **WHEN** a rede não informa as curtidas
- **THEN** a tela mostra "sem dado"

#### Scenario: Métrica recusada
- **WHEN** o Instagram recusa uma métrica para um tipo de post
- **THEN** as outras métricas são gravadas e a leitura continua

### Requirement: Números com anúncio do Instagram
O painel MUST guardar e mostrar, separados dos números sem anúncio, as views, o alcance, as curtidas e os comentários do Instagram com os anúncios somados.

#### Scenario: Post anunciado
- **WHEN** o Instagram informa 9.315 views sem anúncio e 190.058 com anúncio
- **THEN** a tela do post mostra os dois números e a diferença, e o ganho e o gráfico de views seguem sem anúncio

#### Scenario: Número com anúncio recusado
- **WHEN** o Instagram recusa os números com anúncio de um post
- **THEN** eles aparecem como "sem dado", e os números sem anúncio são gravados

#### Scenario: Erro ao ler os números com anúncio
- **WHEN** a leitura dos números com anúncio falha por outro motivo, como falta de permissão
- **THEN** os números sem anúncio dos posts são gravados, a tela de conexões mostra o erro, e esses posts são relidos até dar certo

### Requirement: Economia de chamadas
O painel MUST ler diariamente os posts de até 90 dias e semanalmente os mais antigos.

#### Scenario: Post antigo
- **WHEN** um post de 100 dias foi lido ontem
- **THEN** ele não é lido hoje e volta a ser lido em até 7 dias

### Requirement: Conta do Instagram
O painel MUST ler a única conta do Instagram que o token alcança, e parar com o motivo na tela se não houver exatamente uma.

#### Scenario: Conta da loja autorizada
- **WHEN** o token alcança uma conta
- **THEN** os posts dela são lidos, e o token não é gravado no banco

#### Scenario: Nenhuma conta, ou mais de uma
- **WHEN** o token não alcança conta nenhuma, ou alcança várias
- **THEN** nada é gravado, e a tela de conexões mostra o motivo

### Requirement: Números do TikTok digitados
O painel MUST aceitar os números de um post do TikTok digitados junto com o link.

#### Scenario: Mesmo post em outra semana
- **WHEN** alguém digita novos números para um link já cadastrado
- **THEN** um novo registro é somado ao histórico do mesmo post

#### Scenario: Link inválido
- **WHEN** o link não é de um vídeo ou de uma publicação de fotos do TikTok
- **THEN** nada é gravado, e a tela explica o motivo
