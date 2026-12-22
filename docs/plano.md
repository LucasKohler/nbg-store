# Plano: levar o design NBG v5 para a Nuvemshop

> **Atualizado em 22/12/2026.** O Lucas escolheu o Impulso, que libera o fork, e aprovou o design v5. O tema está pronto em `tema/`, e a instalação está em `tema/README.md`. O que vem abaixo é o plano do v3, sem fork, mantido como registro.

# Registro: plano do v3, sem fork

Verificado em 21/12/2026 na loja pública e na documentação oficial. Nada foi alterado na loja.

## Decisão: sem fork do tema

A loja usa o **Ipanema 1.11.2**, um tema com seções, sem alterações no código (`custom: false`, `forked: false`). Ele aceita seções personalizadas com um bloco "Código" (HTML, CSS e JavaScript).

| | Seções com bloco de código | Fork do tema |
|---|---|---|
| O que permite | Seções novas e CSS próprio | Alterar qualquer arquivo |
| Atualizações do Ipanema | Continuam automáticas | Passam a exigir revisão manual |
| Volta atrás | Remover a seção | Não se desfaz no próprio tema; é preciso criar outro |
| Plano | A documentação não cita restrição | Página de preços destaca o acesso ao código no Impulso (R$ 189/mês) |

Limites do bloco de código: 50.000 caracteres e um bloco por seção. As fotos precisam vir da loja, e não embutidas como nas telas do Stitch.

## O que cada peça exige

| Peça | Como fazer | Situação |
|---|---|---|
| Cores, fontes, cantos cortados | Configurações do tema e CSS personalizado | Viável |
| Seleção de personagem na home | Seção personalizada com bloco de código | Viável. Os cards da loja publicam preço, estoque e variações no HTML (`data-variants`) |
| Desconto 10/15/20% | Promoção nativa "Desconto progressivo por quantidade" | Viável. Conferir no painel como está configurada hoje |
| Medidor de combo na home e no produto | Bloco de código, lendo `LS.cart` e o evento `cart.updated` | Viável em princípio; testar em rascunho |
| Medidor dentro do carrinho lateral | JavaScript inserido no carrinho do tema | **Incerto.** Testar em rascunho; pode exigir fork |
| Área de compra do produto | CSS sobre a estrutura do tema | **Parcial.** O tema fixa a estrutura dessa área |
| Cards do catálogo com escolha de tamanho | CSS e a compra rápida do tema | **Parcial.** O desenho exato pode exigir fork |

## Etapas

Todas em um rascunho do tema, com link de prévia. Publicar só com a aprovação do Lucas.

1. **Base:** rascunho do Ipanema, cores, fontes e botões.
2. **Home:** seleção de personagem, medidor de combo e vitrine de produtos.
3. **Produto e catálogo:** CSS, tabela de medidas em texto e medidor.
4. **Carrinho:** testar o medidor. Decidir sobre o fork só aqui, se ele não funcionar.
5. **Prévia:** compra de teste até o checkout em celular real e medição de velocidade antes e depois.

## Ganho imediato, sem código

A home já tem uma seção de produtos em destaque (`featured_products_1`), mas ela está **vazia**. Escolher os produtos em destaque no painel já coloca itens à venda na home atual.

## Falta para começar

- Plano atual da loja na Nuvemshop.
- Lucas autorizar a CLI da Nuvemshop pelo navegador (`nuvemshop auth login`). O token não deve ir para o chat nem para o Git.
- Confirmar as medidas da Oversized Scorpion (P: 58 × 78 ou 55 × 74 cm).
- Confirmar preço e frete grátis (site: R$ 99,90 e R$ 350; plano: R$ 125 e R$ 270/300).

## Fontes

- [Desenvolvimento de temas com seções e fork](https://dev.nuvemshop.com.br/en/docs/developer-tools/cli/theme-development)
- [Seções personalizadas no Ipanema](https://atendimento.nuvemshop.com.br/pt_BR/layout-ipanema/como-adicionar-secoes-personalizadas-na-minha-loja-com-o-layout-ipanema-na-nuvemshop)
- [Edição do código do layout](https://atendimento.nuvemshop.com.br/pt_BR/personalizacao-avancada-do-layout/como-editar-o-codigo-do-layout-da-minha-loja)
- [Desconto progressivo por quantidade](https://atendimento.nuvemshop.com.br/pt_BR/promocoes/como-criar-desconto-progressivo-por-quantidade-de-produto)
- [Planos e preços](https://www.nuvemshop.com.br/planos-e-precos)
