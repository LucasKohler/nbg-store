{% set s = section.settings %}
{% set minimo = settings.nbg_combo_min | default(2) %}{% set pct = settings.nbg_combo_pct | default(10) %}
<div class="nbg n-in n-p-catalogo">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: category.name } %}
  <section class="n-page-banner">
    <div class="n-wrap">
      <div>
        <span class="n-tag n-cyan n-micro" data-rev>{% if category.products_count > 0 %}{{ category.products_count }} {{ category.products_count == 1 ? 'peça' : 'peças' }}{% else %}{{ s.selo }}{% endif %}</span>
        <h1 class="n-display" data-rev="titulo">{{ category.name }}</h1>
        {% if category.description %}<div class="n-banner-texto" data-rev>{{ category.description | raw }}</div>{% elseif s.texto %}<p data-rev>{{ s.texto }}</p>{% endif %}
      </div>
      <div class="n-banner-combo n-so-desk" data-rev>
        <div class="n-micro">Combo progressivo ativo</div>
        <div class="n-banner-combo-t">{{ pct }}% OFF a partir de {{ minimo }} peças</div>
        <div class="n-banner-combo-d">Misture estampas e tamanhos à vontade</div>
      </div>
    </div>
  </section>
  <div class="n-combo-strip"><div class="n-wrap"><span>⚡ Leve {{ minimo }}+ peças e ganhe {{ pct }}% OFF automático no carrinho</span><span class="n-so-desk">Frete grátis Sul/Sudeste acima de R$ {{ settings.nbg_frete_perto | default(250) }} · Demais regiões acima de R$ {{ settings.nbg_frete_longe | default(350) }}</span></div></div>
  <div class="n-plp">
    <div class="n-wrap n-plp-layout">
      <aside class="n-filters" id="n-filtros" aria-label="Filtros">
        <div class="n-gaveta-topo n-so-cel"><span class="n-micro">Filtros</span><button type="button" class="n-iconbtn" data-nbg-filtros aria-label="Fechar os filtros">{% include 'snippets/nbg/icone.tpl' with { nome: 'fechar' } %}</button></div>
        {% include 'snippets/nbg/filtros.tpl' with { modo: 'lateral' } %}
      </aside>
      <section aria-label="Produtos">
        <div class="n-m-bar n-so-cel">
          <button type="button" class="n-fchip n-on" data-nbg-filtros aria-controls="n-filtros" aria-expanded="false">Filtrar</button>
          {% for c in category.subcategories %}<a class="n-fchip" href="{{ c.url }}">{{ c.name }}</a>{% endfor %}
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
