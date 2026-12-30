# TikTok Shop da NBG

Material da loja no TikTok Shop, seguindo o guia visual e a identidade digital (B "Controle 3D").

- `loja/`: cabeçalho 780x720, `logo-branco.png` (o painel só aceita logo branco), logo transparente e capas quadradas das coleções.
- `descricao/`: banners 1200x1200 para a descrição (medidas, modelagens, material, cuidados). Não vão na galeria.
- `fotos/<SKU>/`: fotos da galeria, 1200x1200, fundo branco, sem texto. A 01 é a capa.
- `catalogo.json`: título, descrição, preço, variações (P ao G1) e fotos de cada peça. `fora.csv`: o que ficou de fora e por quê.

Refazer: `node tiktok/fundo-branco.cjs <fotos> SAM-`, `node tiktok/tradicional.cjs <fotos>`, `node tiktok/gerar.cjs`, `python tiktok/catalogo.py <pasta do x.py> <nbg-marketplaces>`.

Preços: Tradicional R$ 99,90, Samurai R$ 109,90. Sem Oversized, Naruto, One Piece, Dragon Ball ou canecas.

## Cadastro no painel

- `robo.js` preenche o formulário "Adicionar produto" e só clica em "Salvar como rascunho". `fila.js` roda várias peças ao mesmo tempo dentro da página do painel.
- `links.json`: endereços dos banners na Central de mídia. `modelo-tiktok.xlsx` e `planilha.py` geram a planilha de cadastro em massa. Ela não foi usada: não achei opção de rascunho, e o envio pode ir direto para análise.
- Em 24/12/2026 as 94 peças foram salvas como rascunho. Abrir muitos rascunhos em sequência faz o TikTok pedir CAPTCHA: vá devagar.
- Conferência completa em 24/12/2026: as 94 peças foram reabertas. 25 tradicionais estavam na categoria feminina de camisetas e foram passadas para a masculina com `corrige-categoria.js`. `confere.js` reabre os rascunhos um por vez, só lendo, e para se aparecer CAPTCHA.
