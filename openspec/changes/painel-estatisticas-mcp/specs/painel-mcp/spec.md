## ADDED Requirements

### Requirement: Só entra quem tem login para o MCP
O sistema SHALL responder em `/mcp` apenas a identidades válidas do aplicativo Access do MCP.

#### Scenario: Sem login ou sem configuração
- **WHEN** chega um pedido a `/mcp` sem identidade, com identidade vencida ou sem `ACCESS_AUD_MCP` configurado
- **THEN** a resposta é 403 e nenhum dado é lido

#### Scenario: Login do MCP em outra rota
- **WHEN** a identidade do MCP é usada em uma tela ou em `/api/`
- **THEN** a resposta é 403 e nada é gravado

### Requirement: Ferramentas só de leitura, com as contas das telas
O sistema SHALL oferecer ferramentas que devolvem os mesmos números das telas, sem gravar nada.

#### Scenario: Mesmo número da tela
- **WHEN** um agente chama `panorama` com um período
- **THEN** vendas, lucro e pedidos são iguais aos da Visão geral no mesmo período

#### Scenario: Período inválido
- **WHEN** a data não existe
- **THEN** a ferramenta devolve um erro com a explicação, e o servidor continua respondendo

### Requirement: Dado de cliente só no atendimento
O sistema SHALL oferecer a consulta de cliente só em `/mcp/atendimento`, e MUST NOT devolver em `/mcp` nome, contato, documento, endereço ou código interno.

#### Scenario: Busca em todas as ferramentas de `/mcp`
- **WHEN** todas as ferramentas de `/mcp` são chamadas com clientes de teste
- **THEN** nenhum dado pessoal nem código interno aparece, e a consulta de cliente não está na lista

#### Scenario: Cliente pelo telefone
- **WHEN** o agente do atendimento busca um telefone, com ou sem o código do país
- **THEN** recebe até 5 pedidos desse telefone, com nome e cidade

#### Scenario: Abrir o pedido
- **WHEN** o agente abre um dos pedidos
- **THEN** recebe contato, endereço de entrega, peças, pagamento, envio e rastreio, sem CPF e sem dados de cartão

#### Scenario: Nada guardado
- **WHEN** a consulta termina ou a loja responde com erro
- **THEN** nome, contato e endereço não estão em nenhuma tabela nem no registro de erros
