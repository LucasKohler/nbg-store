{% set s = section.settings %}
<div class="nbg">
  <section class="n-sec n-universos" id="universos">
    <div class="n-wrap"><div class="n-sec-head"><div><span class="n-kicker n-micro" data-rev>Universos</span><h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2></div><a class="n-link" href="{{ s.link ? s.link : store.products_url }}">Ver todos →</a></div></div>
    <div class="n-uni-grid">{% for block in section.blocks %}{% include 'blocks/' ~ block.type ~ '.tpl' with { block: block } %}{% endfor %}</div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Universos",
  "class": "section-nbg",
  "blocks": [{ "type": "nbg-universo", "limit": 6 }],
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Escolha seu universo" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Ver todos" }
  ],
  "presets": [{ "name": "NBG · Universos", "blocks": [{ "type": "nbg-universo" }] }]
}
{% endschema %}
