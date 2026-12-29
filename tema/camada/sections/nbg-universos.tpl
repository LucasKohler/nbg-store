{% set s = section.settings %}
<div class="nbg">
  <section class="n-sec n-universos" id="universos">
    <div class="n-wrap"><div class="n-sec-head"><div><span class="n-kicker n-micro" data-rev>Universos</span><h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2></div><a class="n-link" href="{{ s.link ? s.link : store.products_url }}">Ver todos →</a></div></div>
    <div class="n-uni-grid">{% set universos = [] %}{% for c in categories %}{% if c.subcategories | length > 0 %}{% set universos = universos | merge([c]) %}{% endif %}{% endfor %}
    {% if s.automatico and universos %}
      {# Cada categoria com subcategorias vira uma fatia. O bloco com o mesmo link dá a imagem e a cor #}
      {% set cores = ['#7A35D8', '#08775A', '#E0281E', '#1766C2'] %}
      {% for c in universos | take(6) %}
        {% set visual = null %}{% for block in section.blocks %}{% if block.settings.link and ((block.settings.link | trim('/')) ~ '/') in (c.url ~ '/') %}{% set visual = block %}{% endif %}{% endfor %}
        {% set series = [] %}{% for sub in c.subcategories | take(4) %}{% set series = series | merge([sub.name | split('(') | first | trim]) %}{% endfor %}
        {% include 'blocks/nbg-universo.tpl' with { block: visual, categoria: c, series: series | join(' · '), cor: cores[loop.index0 % 4] } %}
      {% endfor %}
    {% else %}{% for block in section.blocks %}{% include 'blocks/' ~ block.type ~ '.tpl' with { block: block, categoria: null } %}{% endfor %}{% endif %}</div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Universos",
  "class": "section-nbg",
  "blocks": [{ "type": "nbg-universo", "limit": 6 }],
  "settings": [
    { "type": "setting", "setting_type": "toggle", "id": "automatico", "label": "Montar com as categorias da loja que têm subcategorias", "default": true },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Escolha seu universo" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Ver todos" }
  ],
  "presets": [{ "name": "NBG · Universos", "blocks": [{ "type": "nbg-universo" }] }]
}
{% endschema %}
