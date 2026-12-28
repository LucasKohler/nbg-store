## ADDED Requirements

### Requirement: Estatísticas de clientes, peças e pedidos
O sistema SHALL mostrar, por período e canal, valor médio e mediano do pedido, peças por pedido, recompra, peças compradas juntas, participação das peças no lucro, prazo de envio, cancelamento e devolução.

#### Scenario: Volta em 90 dias
- **WHEN** um cliente fez a primeira compra há 40 dias e não voltou
- **THEN** ele fica fora da taxa de volta em 90 dias

#### Scenario: Peças juntas
- **WHEN** duas peças aparecem no mesmo pedido em pelo menos 3 pedidos
- **THEN** o par aparece com a quantidade de pedidos

#### Scenario: Poucos dados
- **WHEN** uma taxa ou mediana tem menos de 20 casos
- **THEN** a tela mostra "poucos dados" e a quantidade, sem a taxa
