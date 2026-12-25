# painel-gastos

Orquestrador: Claude (pedido direto do Lucas) · Revisor: agy (pedido direto do Lucas)
Trilha: Completa
Dependências novas: nenhuma
Migração: três tabelas novas no banco do painel, `gastos_fixos` e `anuncios` (`painel/migrations/0002_gastos.sql`) e `fechamentos` (`painel/migrations/0003_fechamentos.sql`). Nenhuma tabela existente muda.

## Why

O painel mostra o lucro dos pedidos, mas não desconta o plano da loja, os aplicativos, o contador nem os anúncios. O Lucas ainda não vê quanto a loja lucrou de verdade no mês, nem guarda um resultado que não mude depois.

## What Changes

- Tela **Gastos**, aberta pelo Financeiro, para cadastrar os gastos fixos do mês e o que foi gasto em anúncios.
- **Lucro final** = lucro dos pedidos − anúncios − gastos fixos, na Visão geral, no Financeiro, no gráfico por mês e na planilha.
- Tela **Fechar mês**, em três passos (pendências, conferir, fechar), que guarda os números daquele mês. Dá para reabrir.

**Regras que o Lucas aprova aqui:**
1. O gasto fixo vale do mês escolhido em diante, até ser trocado. Para encerrar, grava-se zero a partir de um mês.
2. O anúncio é lançado por plataforma e por datas ("Meta, 1 a 24/12, R$ 500"). Datas repetidas na mesma plataforma são recusadas, para não contar duas vezes.
3. No meio do mês, cada gasto entra na proporção dos dias. Em 24 de dezembro entram 24 de 31 dias do plano da loja. Assim, a comparação com 1 a 24 de novembro é justa.
4. Só fecha mês que já acabou. Dezembro fecha a partir de 01/01/2027.
5. Mês fechado não trava nada. Se um pedido antigo mudar, o número guardado continua, e a tela mostra a diferença e a opção de reabrir.

**Telas:** seguem o protótipo aprovado do Stitch ("Financeiro" e "Fechar dezembro"), com os componentes que já existem no painel. Diferença: a lista de gastos sai do Financeiro para uma tela própria, porque ganhou os anúncios e o histórico.

**Fora de escopo:** ler anúncios direto da Meta, do Google ou do TikTok; dividir anúncio por canal, peça ou pedido; gasto avulso; repasses a receber; nota fiscal; cupons, estado do cliente, estoque e foto; ligação entre post e peça; Google Analytics.

## Capabilities

### New Capabilities
- `painel-gastos`: cadastro de gastos fixos e anúncios e a conta do lucro final.
- `painel-fechamento`: conferência, fechamento e reabertura do mês.

### Modified Capabilities
Nenhuma.

## Impact

- **Fatias:** (1) gastos, anúncios e lucro final; (2) fechar mês. Um PR para a `dev` por fatia, em sequência. A primeira já é útil sozinha.
- **CI, validador e permissões:** não mudam.
- **Risco:** contar o mesmo custo duas vezes. A tela de gastos avisa que custo de peça, taxa e imposto das vendas já estão na conta dos pedidos.
- **Como desfazer:** `git revert` e nova publicação. As tabelas novas ficam sem uso e não atrapalham a versão anterior. A migração entra antes da publicação, com o ok do Lucas.
- **Na publicação, também com o ok do Lucas:** reler os pedidos desde 01/01/2026. A primeira carga buscou só os alterados nos últimos 90 dias, e por isso agosto aparece com 5 pedidos, e setembro pode estar incompleto.
