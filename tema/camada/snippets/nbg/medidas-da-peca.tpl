{#- Lê a tabela que está na descrição do produto ("P: Comprimento 74 cm | Largura 55 cm | Manga 24 cm").
    Parâmetro: peca. Sai "P 55 74 24; M 58 77 25", o formato do medidas.tpl; vazio se a descrição não tiver. -#}
{#- GG termina em G: troca o nome antes para um não casar com o outro -#}
{%- set texto = peca.description | striptags | split('GG:') | join('DOIS:') -%}
{%- set saida = '' -%}
{%- for par in ['P|P', 'M|M', 'G|G', 'GG|DOIS', 'G1|G1', 'G2|G2', 'G3|G3'] -%}
  {%- set nome = par | split('|') -%}
  {%- set depois = texto | split(nome[1] ~ ': Comprimento ') -%}
  {%- if depois | length > 1 -%}
    {%- set linha = depois[1] | slice(0, 60) -%}
    {%- set largura = linha | split('Largura ') -%}{%- set manga = linha | split('Manga ') -%}
    {%- if largura | length > 1 and manga | length > 1 -%}
      {%- set saida = saida ~ (saida ? '; ' : '') ~ nome[0] ~ ' ' ~ (largura[1] | split(' ') | first) ~ ' ' ~ (linha | split(' ') | first) ~ ' ' ~ (manga[1] | split(' ') | first) -%}
    {%- endif -%}
  {%- endif -%}
{%- endfor -%}
{{- saida -}}
