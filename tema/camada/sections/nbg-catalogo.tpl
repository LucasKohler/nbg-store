{% paginate by 24 %}
{% set s = section.settings %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-texto' } %}{% endset %}{% set combo = combo | trim %}{% set faixas %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-faixas' } %}{% endset %}{% set faixas = faixas | trim %}{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor' } %}{% endset %}{% set frete = frete | trim %}
<div class="nbg n-in n-p-catalogo">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: category.name } %}
  <section class="n-page-banner">
    <div class="n-wrap">
      <div>
        <span class="n-tag n-cyan n-micro" data-rev>{% if category.products_count > 0 %}{{ category.products_count }} {{ category.products_count == 1 ? 'peça' : 'peças' }}{% else %}{{ s.selo }}{% endif %}</span>
        <h1 class="n-display" data-rev="titulo">{{ category.name }}</h1>
        {% if category.description %}<div class="n-banner-texto" data-rev>{{ category.description | raw }}</div>{% elseif s.texto %}<p data-rev>{{ s.texto }}</p>{% endif %}
      </div>
      {% if combo %}<div class="n-banner-combo n-so-desk" data-rev>
        <div class="n-micro">Combo progressivo ativo</div>
        <div class="n-banner-combo-t">{{ combo }}</div>
        <div class="n-banner-combo-d">{{ faixas == combo ? 'Misture estampas e tamanhos à vontade' : faixas }}</div>
      </div>{% endif %}
    </div>
  </section>
  {% if combo or frete %}<div class="n-combo-strip"><div class="n-wrap">{% if combo %}<span>⚡ {{ combo }}, automático na sacola</span>{% endif %}{% if frete %}<span{% if combo %} class="n-so-desk"{% endif %}>Frete grátis acima de {{ frete }}</span>{% endif %}</div></div>{% endif %}
  <div class="n-plp">
    <div class="n-wrap n-plp-layout">
      <aside class="n-filters" id="n-filtros" aria-label="Filtros">
        <div class="n-gaveta-topo n-so-cel"><span class="n-micro">Filtros</span><button type="button" class="n-iconbtn" data-nbg-filtros aria-label="Fechar os filtros">{% include 'snippets/nbg/icone.tpl' with { nome: 'fechar' } %}</button></div>
        {% include 'snippets/nbg/filtros.tpl' with { modo: 'lateral' } %}
      </aside>
      <section aria-label="Produtos">
        <div class="n-m-bar n-so-cel">
          <button type="button" class="n-fchip n-on" data-nbg-filtros aria-controls="n-filtros" aria-expanded="false">Filtrar</button>
          {# A Nuvemshop lista aqui até categoria oculta: COMBOS saiu da loja -#}{% for c in category.subcategories %}{% if c.name != 'COMBOS' %}<a class="n-fchip" href="{{ c.url }}">{{ c.name }}</a>{% endif %}{% endfor %}
        </div>
        <div class="n-plp-bar">
          <div class="n-plp-count" role="status">{% if category.products_count > products | length %}Exibindo <b>{{ products | length }}</b> de <b>{{ category.products_count }}</b> peças{% else %}<b>{{ products | length }}</b> {{ products | length == 1 ? 'peça' : 'peças' }}{% endif %}</div>
          <div class="n-ordenar"><span class="n-micro n-so-desk">Ordenar:</span>{% include 'snippets/nbg/ordenar.tpl' %}</div>
        </div>
        {% if products %}
          <div class="n-pgrid js-product-table">{% for produto in products %}{% include 'snippets/nbg/card.tpl' with { produto: produto } %}{% endfor %}</div>
          {% include 'snippets/nbg/paginas.tpl' %}
        {% else %}
          <div class="n-vazio"><h2 class="n-display">Nada por aqui</h2><p>{{ has_applied_filters ? 'Nenhuma peça combina com esses filtros.' : 'Esta coleção ainda não tem peças.' }}</p>{% if has_applied_filters %}<button type="button" class="n-btn n-btn-buy n-pixel-step js-remove-all-filters-private">Limpar filtros</button>{% else %}<a class="n-btn n-btn-buy n-pixel-step" href="{{ store.products_url }}">Ver todas as peças</a>{% endif %}</div>
        {% endif %}
      </section>
    </div>
  </div>
  {% include 'snippets/nbg/garantias.tpl' %}
</div>
{% schema %}
{
  "name": "NBG · Catálogo",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["category"] },
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "selo", "label": "Selo quando a categoria não informa a quantidade", "default": "Coleção" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto quando a categoria não tem descrição", "default": "Algodão 100% encorpado, gola grossa 3cm e estampa gigante A2 nas costas. Escolha seu universo e monte seu combo." }
  ]
}
{% endschema %}
