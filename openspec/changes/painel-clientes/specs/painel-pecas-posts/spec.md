# Spec Delta

## Purpose
Mostra a foto de cada peça e liga os posts às peças que eles mostraram.

## ADDED Requirements

### Requirement: Foto da peça
O painel MUST mostrar a primeira foto do produto na lista de Produtos e na página da peça, e MUST aceitar só imagens do endereço de fotos da Nuvemshop.

#### Scenario: Peça com foto
- **WHEN** a leitura diária traz o produto com fotos
- **THEN** a lista e a página da peça mostram a primeira, com o nome da peça como texto alternativo

#### Scenario: Sem foto ou endereço estranho
- **WHEN** o produto não tem foto, ou o endereço dela é de outro site
- **THEN** a peça aparece com um espaço neutro, e nada é carregado de fora

### Requirement: Peças de um post
A página do post MUST permitir ligar e desligar peças do catálogo do site, guardando quem ligou. O painel MUST NOT ligar uma peça sem confirmação.

#### Scenario: Sugestão pelo título
- **WHEN** o título do post contém o nome do personagem de uma peça
- **THEN** a peça aparece como sugestão, desmarcada, até alguém confirmar

#### Scenario: Peça desconhecida
- **WHEN** o envio traz uma peça ou um post que não existe
- **THEN** nada é gravado, e a tela diz o que está errado

#### Scenario: Nova leitura do post
- **WHEN** os números do post são lidos de novo
- **THEN** as peças ligadas continuam as mesmas

### Requirement: Vendas antes e depois do post
A página do post MUST comparar as unidades vendidas das peças ligadas nos 7 dias antes da publicação com as do dia da publicação e dos 6 seguintes, e avisar que a comparação não prova que a venda veio do post.

#### Scenario: Post com uma semana
- **WHEN** a peça ligada vendeu 2 unidades nos 7 dias antes e 5 nos 7 dias a partir do post
- **THEN** a tela mostra 2 antes e 5 depois

#### Scenario: Post recente
- **WHEN** o post tem 3 dias, contando o da publicação
- **THEN** a comparação usa 3 dias de cada lado e informa "3 de 7 dias"

#### Scenario: Post sem data
- **WHEN** a data de publicação é desconhecida
- **THEN** a tela mostra as peças ligadas, sem a comparação

### Requirement: Posts de uma peça
A página da peça MUST listar os posts ligados a ela, com rede, data e views, também quando a peça não vendeu no período.

#### Scenario: Peça com posts
- **WHEN** dois posts foram ligados à peça
- **THEN** a página lista os dois, do mais novo para o mais antigo, com atalho para cada um
