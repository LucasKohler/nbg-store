{% set nomes = { 'user': 'Destaques', 'best-selling': 'Mais vendidos', 'created-descending': 'Lançamentos', 'price-ascending': 'Menor preço', 'price-descending': 'Maior preço', 'alpha-ascending': 'A–Z', 'alpha-descending': 'Z–A', 'created-ascending': 'Mais antigos' } %}
<select class="n-sort-sel js-sort-by-private" aria-label="Ordenar por">
  {% for metodo in sort_methods | default(['best-selling', 'created-descending', 'price-ascending', 'alpha-ascending']) %}
    {% if nomes[metodo] is defined %}<option value="{{ metodo }}"{% if sort_by == metodo %} selected{% endif %}>{{ nomes[metodo] }}</option>{% endif %}
  {% endfor %}
</select>
