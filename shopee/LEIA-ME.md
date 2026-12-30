# Decoração da Shopee: roteiro de publicação

Abra `previa.html` para ver o conjunto. As artes estão em `banners/`. Preços e textos ficam em `gerar.cjs`; para refazer tudo: `node shopee/gerar.cjs`.

## Estado em 22/12/2026

Categorias ativas e decoração publicada no app e no PC.

- **Kits:** 30 anúncios no ar, todos na categoria Kits.
- **Prazo de postagem:** 5 dias, sob encomenda, nos 230 anúncios ativos.
- **Categorias:** as sete estão ativas.
- **Decoração do app e do PC:** publicadas, com artes e links.

| Categoria | Produtos | Como atualiza |
| --- | --- | --- |
| Kits | 30 | à mão |
| Anime | 71 | à mão |
| Jogos de Luta | 64 | à mão |
| Heróis | 39 | à mão |
| RPG e Games | 49 | à mão |
| Camisetas Tradicionais | 89 | sozinha, pela categoria Camisetas da Shopee |
| Regatas Samurai | 141 | sozinha, pela categoria Regatas da Shopee |

Kit novo precisa ser incluído à mão em Kits e no universo dele. Produto novo, no universo dele. Cadastre com prazo de 5 dias.

## Para mudar algo

Edite em Decoração da Loja, clique em "Salvar" e depois em "Publicar". App e PC são publicados separadamente. A mudança leva de 15 a 30 minutos. Não oculte uma categoria usada em banner ou vitrine.

## Ordem montada

| Ordem | Componente | Arte (`app` / `pc`) | Link |
| --- | --- | --- | --- |
| 1 | Imagem de capa | `design/banners/shopee-capa.png` nos dois, desde 24/12/2026 (antes, `app/01`) | sem link |
| 2 | Carrossel: 1:1 no app, 2:1 no PC | `02-carrossel-1`, `2` e `3` | Kits, Regatas Samurai, Camisetas Tradicionais |
| 3 | Várias áreas clicáveis | `03` | Anime, Jogos de Luta, Heróis, RPG e Games |
| 4 | Produtos Principais | nativo | |
| 5 | Imagem única | `04` | Regatas Samurai |
| 6 | Produto por categoria | fundo `app/07` | Regatas Samurai |
| 7 | Imagem única | `05` | Camisetas Tradicionais |
| 8 | Produto por categoria | fundo `app/08` | Camisetas Tradicionais |
| 9 | Imagem única | `06` | sem link |
| 10 | Lista de categorias | nativo | |

"Copie a Decoração do Aplicativo" substitui o rascunho do PC inteiro. Depois de copiar, é preciso trocar as artes pelas da pasta `pc` e refazer as áreas clicáveis.

## Onde este kit difere do guia

| Guia | Loja real | O que fiz |
| --- | --- | --- |
| "Pronta entrega" | Anúncio diz "Sob encomenda: envio após 10 dias da compra" | Banner diz sob encomenda |
| Samurai com "manga ampla" | É regata, sem manga | "Regata Samurai, corte amplo" |
| "Estampa autoral" | Os personagens são de terceiros | Tirei a palavra |
| Capa 1200×675 | O editor pede 1200×518 | 1200×518 |
| Kit 2 Canecas | Nenhuma caneca ativa | Sem banner de caneca |
| Cupom de R$ 12 acima de R$ 179 | Come o ganho do kit: o líquido cai de R$ 143,31 para perto de R$ 133, menos que os R$ 139,83 de duas avulsas | Não recomendo |
