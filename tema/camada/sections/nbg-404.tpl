<div class="nbg n-in n-p-404">
  <section class="n-ko">
    <div class="n-ko-giant n-display" aria-hidden="true">K.O.</div>
    <img src="{{ 'images/nbg/recorte-akaza.webp' | static_url }}" alt="" width="800" height="800">
    <div class="n-ko-texto"><span class="n-tag n-micro">Erro 404</span><h1 class="n-display">Essa página caiu no primeiro round</h1><p>O endereço mudou ou a peça saiu de linha.</p><div class="n-ko-cta"><a class="n-btn n-btn-buy n-pixel-step" href="{{ store.products_url }}">Escolher outro lutador</a><a class="n-btn n-btn-ghost-light" href="{{ store.url }}">Voltar ao início</a></div></div>
  </section>
</div>
{% schema %}
{ "name": "NBG · 404", "class": "section-nbg", "enabled_on": { "page_templates": ["404"] }, "settings": [] }
{% endschema %}
