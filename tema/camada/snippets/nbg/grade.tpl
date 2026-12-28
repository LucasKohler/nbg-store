{#- Tamanhos que a loja vende agora, do menor ao maior: "P ao G3". Vazio se as peças da página não têm tamanho. -#}
{%- set ordem = ['PP', 'P', 'M', 'G', 'GG', 'G1', 'G2', 'G3', 'G4', 'G5'] -%}{%- set de = 99 -%}{%- set ate = -1 -%}
{%- for p in sections.primary.products | take(24) -%}{%- for v in p.variations -%}{%- if 'tamanho' in v.name | lower -%}{%- for o in v.options -%}{%- for t in ordem -%}
  {%- if t | lower == o.name | trim | lower -%}{%- set n = loop.index0 -%}{%- if n < de -%}{%- set de = n -%}{%- endif -%}{%- if n > ate -%}{%- set ate = n -%}{%- endif -%}{%- endif -%}
{%- endfor -%}{%- endfor -%}{%- endif -%}{%- endfor -%}{%- endfor -%}
{%- if ate > de -%}{{ ordem[de] }} ao {{ ordem[ate] }}{%- endif -%}
