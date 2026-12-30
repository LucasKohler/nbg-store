# Design

## Acesso ao MCP
- Um segundo aplicativo Access cobre só `<painel>/mcp` e `<painel>/mcp/atendimento`, com Managed OAuth ligado e a mesma lista de e-mails. O Access faz o papel de servidor OAuth e entrega ao Worker o mesmo `Cf-Access-Jwt-Assertion` do navegador.
- O público (`aud`) dele vai em `ACCESS_AUD_MCP`. `identificar` recebe o público esperado: `/mcp` só aceita o do MCP, e o resto só aceita o do painel. Assim o acesso de um agente não serve para `POST /api/...`.
- Alternativa descartada: service token. É uma chave de longa duração em cada computador. Fica para quando um agente precisar rodar sem ninguém para fazer o login.
- Conferido em 28/12/2026: Managed OAuth funciona no endereço `workers.dev` e no plano atual. `/mcp` e `/mcp/atendimento` respondem 401 com o endereço do login, e o painel segue com o login de sempre.

## Protocolo
- Streamable HTTP sem sessão, com resposta em JSON: `initialize`, `ping`, `tools/list`, `tools/call` e notificações (202). `GET` responde 405. `Origin` de outro site é recusado.
- Cada ferramenta chama a mesma função da rota da tela. Nada de conta refeita. Erro de campo volta como erro da ferramenta, com a mensagem da tela.
- Toda resposta traz `unidades`: dinheiro em centavos, dias no fuso de São Paulo.
- Ferramentas da fatia 1: `panorama`, `pedidos`, `pedido`, `produtos`, `peca`, `clientes_cupons_estados`, `frete`, `conteudo`, `post`, `gastos`, `analytics`. As fatias 2 a 4 acrescentam `estatisticas`, `carrinhos`, `redes` e `buscas_google`.
- `analytics` guarda a resposta por 10 minutos por período: o Google aceita 14 mil fichas por hora.

## Consulta de cliente
- Só em `/mcp/atendimento`, que também tem as outras ferramentas. `cliente_buscar` recebe número do pedido, nome, e-mail ou telefone e devolve até 5 pedidos com nome e cidade, para confirmar quem é. `cliente_pedido` abre um pedido com contato, endereço, peças, pagamento, envio e rastreio.
- Número, nome e e-mail usam a busca da Nuvemshop (`q`). Ela não procura telefone: `contatos(pedido_id, telefone)` guarda só o código do telefone, calculado com `CIFRA_CHAVE` como já se faz com o CPF, e o pedido é lido na loja. Uma tarefa própria (`nuvemshop-telefones`) pede só o id e o telefone: tudo na primeira vez, depois o que mudou, de hora em hora. Assim a leitura dos pedidos continua sem pedir nenhum contato.
- Os campos saem de uma lista fechada: CPF, dados de pagamento e observações internas nunca passam. Nada vai para o registro de erros. Fica no registro só a hora, o e-mail de quem entrou e o número do pedido.
- O texto que o cliente escreveu é marcado como dado, não como instrução para o agente.
- A confirmar na primeira leitura: se a permissão atual da loja entrega contato, endereço e rastreio.

## Estatísticas
- Recompra usa `compras` (todo o histórico do site, sem valor). Valor por cliente só considera pedidos que estão no painel, e a tela diz desde quando.
- Quem comprou há menos de 90 dias fica fora da taxa de volta em 90 dias: ainda não teve o prazo.
- Mínimos: 20 casos para taxa ou mediana, 3 pedidos para um par de peças.

## Fontes
- `carrinhos(id, criado_em, valor, concluido_em, itens)`; a Nuvemshop só entrega os últimos 30 dias, então o histórico começa na publicação. Usa a permissão de pedidos que o painel já tem, a confirmar na primeira leitura.
- `medidas_conta(rede, dia, metrica, recorte, valor)`. Métrica recusada pela rede fica sem dado e não derruba a leitura dos posts.
- Search Console: a conta de serviço do Analytics, como usuária da propriedade, lida na hora. Meta: gasto por dia e campanha. Mês com gasto lido não soma o digitado da mesma plataforma.
