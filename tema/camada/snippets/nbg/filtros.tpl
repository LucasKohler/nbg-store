{# Filtros reais da loja (nome dos valores vem da Nuvemshop). Parâmetro: modo ("lateral" ou "fita") #}
{% if modo == 'lateral' and category and category.subcategories %}
  <div class="n-fgroup"><h3>Universo</h3><div class="n-fchips"><a class="n-fchip n-on" href="{{ category.url }}">Todos</a>{# A Nuvemshop lista aqui até categoria oculta: COMBOS saiu da loja -#}{% for c in category.subcategories %}{% if c.name != 'COMBOS' %}<a class="n-fchip" href="{{ c.url }}">{{ c.name }}</a>{% endif %}{% endfor %}</div></div>
{% endif %}
{% for filtro in product_filters %}
  {% if filtro.type == 'price' or filtro.key == 'price' %}
    {% if modo == 'lateral' %}<div class="n-fgroup n-fpreco"><h3>Faixa de preço</h3>{{ component('price-filter', { group_class: 'n-preco', title_class: 'n-escondido', button_class: 'n-btn n-btn-dark n-btn-sm' }) }}</div>{% endif %}
  {% else %}
    <div class="n-fgroup"><h3>{{ filtro.name }}</h3><div class="n-fchips">
      {% for valor in filtro['values'] %}{% if valor.product_count > 0 or valor.selected %}
        <button type="button" class="n-fchip {{ valor.selected ? 'n-on js-remove-filter-private' : 'js-apply-filter-private' }}" data-filter-name="{{ filtro.key }}" data-filter-value="{{ valor.name }}" aria-pressed="{{ valor.selected ? 'true' : 'false' }}">{{ valor.pill_label | default(valor.name) }}</button>
      {% endif %}{% endfor %}
    </div></div>
  {% endif %}
{% endfor %}
{% if has_applied_filters %}<button type="button" class="n-fchip n-limpar js-remove-all-filters-private">Limpar filtros ×</button>{% endif %}
