# painel-lucro

Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
Trilha: Completa
Dependências novas: nenhuma
Migração: banco D1 novo e vazio, só do painel (`painel/migrations/0001_inicial.sql`). Nenhum banco existente muda. `painel/migrations/0006_com_anuncio.sql` acrescenta quatro colunas em `medidas`, para guardar os números do Instagram com anúncio que o Lucas pediu em 25/12/2026. `painel/migrations/0007_entregue.sql` acrescenta a coluna `entregue` em `pedidos` e volta em 45 dias o ponto de leitura da loja, para a previsão que ele pediu no mesmo dia; nada é apagado nem alterado.

## Why

A NBG Store não sabe quanto lucra em cada pedido e peça, e as views de cada dia nas redes se perdem, porque as plataformas informam só o total acumulado. Esta é a primeira entrega da central de produtos, finanças e conteúdo descrita em `docs/painel/plano.md`.

## What Changes

- Serviço novo em `painel/`: Cloudflare Worker, banco D1, telas próprias e login pelo Cloudflare Access.
- Leitura dos pedidos e produtos da Nuvemshop, com cálculo do lucro por pedido e por peça.
- Telas Hoje, Pedidos, Produtos, Conteúdo e Ajustes.
- Coleta diária de YouTube e Instagram, e digitação dos números do TikTok.
- Aviso no Telegram quando uma leitura para.

**Fora de escopo:** Shopee e TikTok Shop, inclusive planilhas; fechamento do mês, gastos fixos e anúncios; ligação entre posts e vendas; stories do Instagram; API do TikTok; nota fiscal e estoque; qualquer escrita na loja ou nas redes; criar contas, cadastrar segredos e publicar o serviço. Nada em `whatsapp/`, `tema/` ou `blocos/` muda.

**Telas:** celular primeiro, com menu das cinco telas. Cores e fontes do `design/DESIGN.md`; laranja só no botão principal. Tabelas simples e gráfico de linha em SVG.
- **Hoje:** vendas, lucro e margem de hoje, 7 dias e mês; pedidos incompletos com o motivo; situação das leituras.
- **Pedidos:** lista com filtro de período e situação; ao abrir, a conta linha a linha, com cada taxa marcada como estimada ou confirmada.
- **Produtos:** unidades, receita, lucro e margem por peça, com filtro por tipo e série.
- **Conteúdo:** posts das três redes, total e ganho no período, e formulário do TikTok.
- **Ajustes:** custos, embalagem, imposto, taxas, tipo da peça e frete digitado.

## Capabilities

### New Capabilities
- `painel-acesso`: quem entra, proteção de gravações, segredos e execução das leituras.
- `painel-lucro`: regras do lucro por pedido.
- `painel-leitura-loja`: leitura de pedidos e produtos da Nuvemshop.
- `painel-telas`: consulta dos números e ajustes de custos e taxas.
- `painel-conteudo`: coleta e exibição das métricas dos posts.

### Modified Capabilities
Nenhuma.

## Impact

- **Fatias:** base; motor de lucro; leitura da loja; conteúdo; consulta; ajustes. Uma branch e um PR só, porque o Claude implementa em sequência.
- **CI, validador e permissões:** não mudam. O `npm test` já encontra os testes de `painel/test/`.
- **Risco:** número errado virar decisão. Por isso as contas têm teste no centavo, falta de dado deixa o pedido incompleto em vez de estimar em silêncio, e o aceite final compara 10 pedidos reais feitos à mão.
- **Como desfazer:** `git revert` tira o código; apagar o Worker e o banco tira o serviço. O painel só lê, então loja e redes não são afetadas.

**Depende do Lucas, sem travar a construção:** aplicativo sob medida só de leitura, chave do YouTube, token do Instagram, Access ligado, taxas do Nuvem Pago, custos das peças e alíquota do Simples.
