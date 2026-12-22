# Tema NBG v5

O design v5 como uma camada sobre o Ipanema, o tema atual da loja. Nada aqui fala com a loja: enviar e publicar são passos seus, no fim deste guia.

- `camada/`: seções, blocos, páginas, CSS, JavaScript e imagens. É o que vai para o tema.
- `instalar.mjs`: põe a camada sobre o tema baixado.
- `previa/`: loja de mentira para ver e testar no computador.

## Ver agora

```powershell
npm install
npm run previa
```

Abra http://localhost:4173. Produtos, estoque, frete e sacola são de mentira. O formulário de cadastro só aparece na loja, porque é o nativo do Ipanema.

## Instalar, depois de assinar o Impulso

O fork trava a versão do Ipanema: as atualizações dele deixam de entrar sozinhas. O comando `theme unfork` não desfaz isso: cria outro tema, sem o nosso código. Por isso o guia trabalha em uma cópia, e o tema atual continua no ar.

1. Instale a CLI e entre na conta. O login abre no navegador; o token não vai para o chat nem para o Git.

   ```powershell
   npm install -g @tiendanube/cli
   nuvemshop auth login
   ```

2. Copie o tema publicado. Anote o id que aparece.

   ```powershell
   nuvemshop theme clone --published --title "NBG v5"
   ```

3. Faça o fork **da cópia** e baixe para uma pasta vazia, fora deste repositório. O `pull` sobrescreve os arquivos da pasta em que você está.

   ```powershell
   nuvemshop theme fork --theme-id <id da cópia>
   nuvemshop theme pull --theme-id <id da cópia>
   ```

4. Rode o instalador. Ele só aceita a pasta de um Ipanema com fork (pelo `manifest.json` do `pull`), guarda os originais em `.nbg-original` e pode rodar de novo sem duplicar nada.

   ```powershell
   node tema/instalar.mjs <pasta do tema>
   ```

5. Confira o que ele listar em "CONFERIR". Dois formatos do Ipanema não estão na documentação:
   - **Lista de produtos** (`products_source`): compare com o uso em `nbg-lutadores`, `nbg-lancamentos`, `nbg-kit`, `nbg-relacionados` e `nbg-sacola`.
   - **Páginas do catálogo** (`paginate`): compare com `nbg-catalogo` e `nbg-busca`.

6. Confira, envie e abra a prévia. O `push` **apaga do tema remoto o que não existe na pasta**: use só na cópia, com a pasta completa, e leia o `diff` antes.

   ```powershell
   nuvemshop theme check
   nuvemshop theme diff --detailed
   nuvemshop theme push --theme-id <id da cópia>
   nuvemshop theme preview
   ```

7. Faça uma compra de teste até o checkout, em um celular de verdade. Só depois publique.

Editou algo no painel depois de instalar? Baixe o tema de novo antes de rodar o instalador. Ele mantém as páginas que você mudou; `--refazer-paginas` volta tudo ao padrão.

## Preencher no painel

| Onde | O quê |
|---|---|
| Início → Lutadores | A lista de produtos e o link da peça em cada lutador. É o link que traz preço e tamanhos |
| Início → Lançamentos e Kit | A lista de lançamentos e o produto do kit |
| Início → Universos | O link de cada universo |
| Sacola, Peça e 404 | A lista de sugestões |
| Configurações do tema → NBG | Pix, parcelas, combo e frete grátis mostrados nos textos |

As etiquetas do produto mudam o visual:

| Etiqueta | Efeito |
|---|---|
| `cor-F5B800` | Fundo colorido no card. Use em foto recortada, sem fundo |
| `serie-Mortal Kombat` | Nome da série acima do título |
| `selo-Drop 01` | Selo amarelo |

## Regras comerciais

Os textos seguem o v5. **O desconto e o frete reais são os do painel**, e em 21/12/2026 eles não batiam:

| | No v5 | Na loja em 21/12/2026 |
|---|---|---|
| Oversized | R$ 125,00 | R$ 99,90 |
| Combo | 10% a partir de 2 peças | 10% (2), 15% (3), 20% (4 ou mais) |
| Frete grátis | R$ 250 no Sul/Sudeste, R$ 350 nas demais | R$ 350 para todos |

Acerte o painel da loja ou os textos antes de publicar. Confira também a tabela de medidas, o Pix de 5% e as 3x sem juros.
