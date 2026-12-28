## ADDED Requirements

### Requirement: Carrinhos abandonados sem dado pessoal
O sistema SHALL guardar de cada carrinho só valor, peças, datas e se virou compra.

#### Scenario: Carrinho com contato
- **WHEN** a loja devolve um carrinho com nome, e-mail, telefone, endereço e link
- **THEN** nada disso aparece em nenhuma tabela, no registro de erros ou nas respostas

#### Scenario: Carrinho que virou compra
- **WHEN** o carrinho lido antes aparece concluído
- **THEN** ele sai dos abandonados

### Requirement: Números das contas nas redes
O sistema SHALL guardar uma leitura por dia de seguidores, alcance e público.

#### Scenario: Métrica recusada
- **WHEN** a rede recusa uma métrica da conta
- **THEN** ela aparece sem dado, e a leitura dos posts termina normalmente

### Requirement: Buscas do Google e gasto da Meta
O sistema SHALL ler as buscas que levam ao site e o gasto de anúncios quando o acesso existir.

#### Scenario: Sem acesso
- **WHEN** o acesso não foi dado
- **THEN** o quadro diz que falta conectar, e as outras telas funcionam

#### Scenario: Gasto digitado e lido
- **WHEN** o mesmo mês tem gasto da Meta digitado e lido
- **THEN** o lucro final conta só o lido
