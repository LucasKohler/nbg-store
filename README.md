# NBG Store

Código e design da loja [NBG Store](https://www.nbgstore.com.br/), que roda na Nuvemshop com o tema Ipanema.

- `design/DESIGN.md`: regras visuais aprovadas (NBG v3).
- `design/telas/`: protótipos navegáveis. São referência, não código da loja.
- `docs/plano.md`: como levar o design para a loja, em etapas.
- `blocos/`: um arquivo HTML por bloco "Código" do editor do tema. O que mostra desconto ou mexe no carrinho leva `combo` ou `carrinho` no nome, porque pede a revisão completa.

`npm test` confere se cada bloco cabe no limite da Nuvemshop (50.000 caracteres) e se o JavaScript não tem erro de sintaxe.

Trabalhe sempre em um rascunho do tema. Publicar na loja só com a aprovação do Lucas. O arquivo `.nuvem` guarda credencial e nunca entra no Git.
