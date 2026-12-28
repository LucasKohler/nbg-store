{# Dados que o nbg.js usa para escolher a variação e pôr na sacola. Parâmetro: produto #}
{%- set variacoes = [] -%}
{%- for variacao in produto.variations -%}
  {%- set opcoes = [] -%}
  {%- for opcao in variacao.options -%}{%- set opcoes = opcoes | merge([opcao.name]) -%}{%- endfor -%}
  {%- set variacoes = variacoes | merge([{ nome: variacao.name, opcoes: opcoes }]) -%}
{%- endfor -%}
data-produto="{{ produto.id }}" data-parcelas="{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas', peca: produto } %}" data-pix-pct="{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: produto } %}"{% if not produto.display_price %} data-sem-preco="1"{% endif %} data-nome="{{ produto.name }}" data-url="{{ produto.url }}" data-variacoes="{{ variacoes | json_encode }}" data-variantes="{{ produto.variants_object | json_encode }}"
