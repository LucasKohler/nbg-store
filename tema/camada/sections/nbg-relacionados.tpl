{% set s = section.settings %}
{% set escolhidos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
{% set produtos = escolhidos ? escolhidos : (template == 'product' ? product.category.products : null) %}
{% if produtos %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-texto' } %}{% endset %}{% set combo = combo | trim %}
<div class="nbg n-in{{ template == 'product' ? '' : ' n-rel-solto' }}">
  <section class="n-rel">
    <div class="n-wrap">
      <span class="n-tag n-micro" data-rev>Complete seu combo{% if combo %}<span class="n-so-desk">&nbsp;· {{ combo }}</span>{% endif %}</span>
      <h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2>
      <div class="n-rel-grid">{% set n = 0 %}{% for produto in produtos %}{% if n < 4 and (template != 'product' or produto.id != product.id) %}{% set n = n + 1 %}{% include 'snippets/nbg/card.tpl' with { produto: produto } %}{% endif %}{% endfor %}</div>
    </div>
  </section>
  {% include 'snippets/nbg/garantias.tpl' %}
</div>
{% endif %}
{% schema %}
{
  "name": "NBG · Combine e ganhe",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["product", "404"] },
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Quem levou essa também levou" },
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Produtos (vazio usa a mesma categoria)" }
  ]
}
{% endschema %}
