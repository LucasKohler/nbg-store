{% set s = section.settings %}
{% set produtos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
{% set kit = produtos | first %}
<div class="nbg">
  <section class="n-sec n-kit" id="kit">
    <div class="n-wrap">
      <div class="n-kit-img" data-rev="moldura"><img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.imagem, arquivo: 'foto-kit.webp' } %}" alt="{{ s.titulo }}" loading="lazy" decoding="async" width="900" height="765"></div>
      <div>
        <span class="n-kicker n-micro n-kicker-am" data-rev>Kit</span>
        <h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2>
        <p data-rev>{{ s.texto }}</p>
        {% if kit and kit.display_price %}
          <div class="n-price-block" data-rev><div class="n-price-main n-tabular">{% include 'snippets/nbg/dinheiro.tpl' with { valor: kit.price } %}</div><div class="n-price-pix"><div class="n-v n-tabular">{% include 'snippets/nbg/dinheiro.tpl' with { valor: (kit.price * (100 - (settings.nbg_pix | default(5))) / 100) | round } %} no Pix</div><div class="n-l">{{ settings.nbg_pix | default(5) }}% OFF no Pix</div></div></div>
          <div class="n-installments n-tabular" data-rev>ou {{ settings.nbg_parcelas | default(3) }}x de {% include 'snippets/nbg/dinheiro.tpl' with { valor: (kit.price / (settings.nbg_parcelas | default(3))) | round } %} sem juros</div>
        {% endif %}
        <a class="n-btn n-btn-buy n-pixel-step" href="{{ kit ? kit.url : (s.link ? s.link : store.products_url) }}">Escolher as peças do kit</a>
      </div>
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Kit",
  "class": "section-nbg",
  "settings": [
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Produto do kit (usa o primeiro)" },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Kit Ultimate Geek" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "3 camisetas oversized e 2 shorts 2 em 1. Você escolhe as estampas e os tamanhos." },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Foto" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Link, se não houver produto" }
  ],
  "presets": [{ "name": "NBG · Kit" }]
}
{% endschema %}
