{# Botões de tamanho. Parâmetros: produto, classe. Sem variação de tamanho, não mostra nada. #}
{% for variacao in produto.variations %}
  {% if 'tamanho' in variacao.name | lower %}
    {% set indice = loop.index0 %}
    {% for opcao in variacao.options %}
      {% set ha = false %}
      {% for v in produto.variants_object %}
        {% set valor = indice == 0 ? v.option0 : (indice == 1 ? v.option1 : v.option2) %}
        {% if valor == opcao.name and v.available %}{% set ha = true %}{% endif %}
      {% endfor %}
      <button type="button" class="{{ classe }}" data-v="{{ indice }}" data-opcao="{{ opcao.name }}" aria-pressed="false"{% if not ha %} disabled title="Tamanho esgotado"{% endif %}>{{ opcao.name }}</button>
    {% endfor %}
  {% endif %}
{% endfor %}
