# tema-v5
Trilha: Completa
Orquestrador: Claude (pedido direto do Lucas) · Revisor: Codex
## Contrato
Problema: o Lucas aprovou o design v5 no Stitch e quer a loja nele. O plano Impulso, que libera o código do tema, ainda não foi assinado; o código precisa ficar pronto para instalar depois.
Cenários:
1. WHEN `npm run previa` roda THEN as 10 páginas do v5 abrem em `localhost:4173`, no computador e no celular, com dados de mentira.
2. WHEN a pessoa escolhe um lutador THEN nome, foto, cor, preço e tamanhos mudam para a peça dele.
3. WHEN a pessoa põe uma peça na sacola sem escolher o tamanho THEN o site pede o tamanho e nada entra na sacola.
4. WHEN `node tema/instalar.mjs <pasta>` roda sobre um Ipanema com fork THEN a camada entra, o resto do tema fica como estava e rodar de novo não muda nada.
5. WHEN a pasta não é um tema com fork ou tem um JSON quebrado THEN o instalador recusa e não grava nada.
6. WHEN o navegador pede menos movimento THEN o conteúdo aparece sem animação.
Fora de escopo: assinar o plano, entrar na conta da Nuvemshop, enviar ou publicar o tema, mudar preço, promoção ou frete no painel.
Risco e como desfazer: nada chega à loja por este PR; `git revert` basta. A instalação é feita em uma cópia do tema; o atual continua guardado e pode ser publicado de novo.
Dependências novas: twig, playwright-core
Migração: nenhuma
## Notas técnicas
- `twig` e `playwright-core` são só de desenvolvimento: um monta a prévia, o outro abre o Chrome para conferir as telas.
- Preço, estoque e desconto vêm sempre da Nuvemshop. Os números do painel "NBG" só alimentam textos e o simulador da home.
- `product_list` e `paginate` não têm formato documentado. O instalador mostra as linhas do Ipanema que os usam, para conferir antes de enviar.
- Revisão R1 (Codex, 9ea781e): 20 achados. Justificados: `LS.data.cart` e o formulário como elemento são o contrato real (`ls.js` da loja inicia e atualiza `LS.data.cart`, e `addToCartEnhanced` aceita `e.get ? e.get() : e`); trocar as seções das páginas do v5 é o pedido, e o instalador agora lista o que saiu; sacola única e página 2 igual são limites da prévia, que atende uma pessoa. Os demais foram corrigidos com teste.
- Revisão R2 (Codex, a6addc7): 6 achados, todos corrigidos com teste. Lucas autorizou uma 3ª leitura, só dessas correções. O instalador confere o `manifest.json` do `pull`; se a CLI não gravar o nome do tema, ele avisa em vez de recusar.
- Revisão R3 (Codex, c6943b8): 2 achados. Corrigido: só a resposta do último pedido de frete vale. Justificado: o `manifest.json` é gerado pela CLI, e o cenário pede um arquivo montado à mão. Lucas autorizou uma 4ª leitura, só dessa correção.
