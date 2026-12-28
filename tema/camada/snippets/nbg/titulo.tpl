{#- Título da página inicial no Google. A Nuvemshop usa ali o nome da loja; o texto vem de Configurações do tema → NBG.
    tags: o HTML do componente head-tags. Se o título não for o nome da loja, nada muda. -#}
{%- set titulo = settings.nbg_titulo_inicio | default('') | trim -%}
{%- if template == 'home' and titulo -%}
  {%- set antes = '<title>' ~ store.name ~ '</title>' -%}{%- set depois -%}<title>{{ titulo }}</title>{%- endset -%}
  {{ tags | replace(antes, depois) | raw }}
{%- else -%}
  {{ tags | raw }}
{%- endif -%}
