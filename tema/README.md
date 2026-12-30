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

5. Leia o que ele listar em "CONFERIR". O formato das listas (`products_source`) e das páginas (`paginate by`) já foi conferido no Ipanema 1.11.2 e no 2.3.1; olhe de novo se a versão mudar.

6. Confira, envie e abra a prévia. O `push` **apaga do tema remoto o que não existe na pasta**: use só na cópia, com a pasta completa, e leia o `diff` antes.

   ```powershell
   nuvemshop theme check
   nuvemshop theme diff --detailed
   nuvemshop theme push --theme-id <id da cópia> --yes
   nuvemshop theme preview
   ```

7. Faça uma compra de teste até o checkout, em um celular de verdade. Só depois publique.

## Quando sair uma versão nova do Ipanema

A atualização cria outro rascunho e não mexe no tema atual. Os arquivos do v5 vão junto; o que se perde são as nossas linhas em `layouts/layout.tpl` e `config/settings_schema.json`, e o instalador as coloca de volta. O aviso de dezenas de "arquivos personalizados" conta também os que nunca mudamos.

```powershell
nuvemshop theme update --theme-id <id do NBG v5> --to <versão> --dry-run
nuvemshop theme update --to <versão> --theme-id <id do NBG v5>
```

Baixe o rascunho novo em outra pasta vazia e siga os passos 4 a 7, sem `--refazer-paginas`, para manter os produtos e links já escolhidos. Cada rascunho ocupa uma das 6 vagas de tema da loja.

Editou algo no painel depois de instalar? Baixe o tema de novo antes de rodar o instalador. Ele mantém as páginas que você mudou; `--refazer-paginas` volta tudo ao padrão.

## Preencher no painel

| Onde | O quê |
|---|---|
| Início → Escolha seu personagem | Ligue "Mostrar os produtos da categoria" e escolha a categoria de destaques: nome, série, preço, tamanhos e ordem vêm dela. O bloco com o link do produto dá o recorte e a cor; sem bloco, aparece a foto do produto. Desligado, vale um bloco por personagem |
| Início → Lançamentos | A lista de lançamentos |
| Início → Combo | A peça do simulador. Vazio, usa a primeira oversized da loja |
| Início → Universos | Nada: cada categoria com subcategorias vira uma fatia. O bloco com o mesmo link dá a imagem e a cor |
| Sacola, Peça e 404 | A lista de sugestões |
| Configurações do tema → NBG | O título da página inicial no Google (até 70 letras), o selo preto dos cards, o frete grátis do Sul e Sudeste, o texto do cashback, a janelinha de cupom, o lembrete de sacola de cliente logado (desligados por padrão) e o endereço do serviço de WhatsApp |

As etiquetas do produto mudam o visual:

| Etiqueta | Efeito |
|---|---|
| `cor-F5B800` | Fundo colorido no card. Use em foto recortada, sem fundo |
| `serie-Mortal Kombat` | Nome da série acima do título |
| `selo-Drop 01` | Selo amarelo |

## Janelinha de cupom e lembrete no WhatsApp

Com "Mostrar a janelinha de cupom" ligada, a primeira peça da sacola abre o convite de 5% OFF uma vez a cada 30 dias; "Avisar o serviço de WhatsApp" liga o envio da sacola de cliente logado. E-mail e telefone do cliente só saem no atributo da página da sacola (que não tem cache); nas outras páginas, na primeira mudança da sacola o script busca a sacola uma vez, lê os atributos, os tira do DOM e guarda só em memória, nada no navegador. O serviço é configurado pelo endereço em Configurações do tema → NBG.

A loja falsa da prévia imita a real: `LS.cart.items` traz `id`, `item_id`, `name` e `quantity` (nada em `LS.data.cart`), o evento `cart.updated` chega antes da lista e do contador, e na página da sacola a lista fica parada até recarregar (ali valem as linhas `.n-citem`).

Na prévia, dá para testar por parâmetros no endereço: `?cupom=1` liga a janelinha, `?lembrete=1&cliente=1` simula cliente logado, `?sem-itens-ls=1` simula `LS.cart.items` ausente (usa o contador da sacola) e `?servico=fora` simula serviço fora do ar (ou `?servico=https://...` para outro endereço). Sem essa opção, o serviço é o próprio `/sacola` da prévia, que guarda os envios; `GET /sacola` mostra o que chegou. `?nbg-teste-cupom=1` liga a janelinha só naquele navegador, mesmo com a opção desligada, e `?nbg-teste-cupom=0` apaga.

## Preços, descontos e frete

Nada disso é digitado no tema. O `snippets/nbg/regra.tpl` lê o painel da Nuvemshop, e os textos mudam sozinhos:

| No site | De onde vem no painel | Sem regra ativa |
|---|---|---|
| Preço e preço riscado | O produto | |
| Combo, faixas e simulador | Promoção por quantidade | Some |
| Frete grátis e barra da sacola | Frete grátis por valor mínimo | Some |
| Desconto no Pix | Desconto do meio de pagamento Pix | Some |
| Parcelas sem juros | Parcelamento do meio de pagamento | Some |
| Universos e atalhos da busca | Categorias e subcategorias | Usa os blocos do editor |
| Formas de pagamento do rodapé | Meios de pagamento ativos | Some |
| "do P ao G3" | Tamanhos dos produtos | Some |

- O desconto progressivo precisa valer para **toda a loja** ou para **uma categoria só**. Com várias categorias, a Nuvemshop conta cada uma separada: 3 camisas + 2 shorts viram 15% e 10%, e não 20% (testado na sacola em 25/12/2026). Os outros tipos de promoção só aparecem na loja toda quando valem para todos os produtos.
- A Nuvemshop só informa ao tema a regra de frete grátis que vale para **todas as zonas** (hoje R$ 300). Só com regras por região, ela não informa nada e o frete grátis some do site. Por isso a regra do país fica ativa junto com a do Sul e Sudeste (R$ 250), e esse segundo valor é repetido em Configurações do tema → NBG: mudou no painel, mude ali também.
- O filtro `replace` da Nuvemshop é `replace('de', 'para')`. Com lista, a seção some da página sem aviso.

Em 22/12/2026 a loja devolvia: combo de 10% (2) e 15% (3 ou mais; desde 25/12/2026, 10% com 2, 15% com 3 ou 4 e 20% com 5 ou mais), frete grátis econômico acima de R$ 300 (R$ 250 no Sul e Sudeste), 3x sem juros e 5% no Pix. A tabela de medidas ainda é um texto do tema: confira antes de publicar.
