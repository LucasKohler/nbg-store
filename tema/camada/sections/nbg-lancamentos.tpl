{% set s = section.settings %}
{% set produtos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
<div class="nbg">
  <section class="n-sec" id="lancamentos">
    <div class="n-wrap">
      <div class="n-sec-head"><div><span class="n-kicker n-micro" data-rev>{{ s.chapeu }}</span><h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2></div><a class="n-link" href="{{ s.link ? s.link : store.products_url }}">Ver todos<span class="n-so-desk"> os lançamentos</span> →</a></div>
      <div class="n-grid4">
        {% for produto in produtos | take(4) %}{% include 'snippets/nbg/card-destaque.tpl' with { produto: produto, frete: s.frete } %}{% endfor %}
      </div>
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Lançamentos",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["home"] },
  "settings": [
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Produtos (mostra os 4 primeiros)" },
    { "type": "setting", "setting_type": "text", "id": "chapeu", "label": "Selo", "default": "New · Lançamentos" },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Lançamentos" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Ver todos" },
    { "type": "setting", "setting_type": "text", "id": "frete", "label": "Linha de frete nos cards", "default": "Frete grátis Sul/Sudeste acima de R$ 250" }
  ],
  "presets": [{ "name": "NBG · Lançamentos" }]
}
{% endschema %}
