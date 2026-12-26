{% set s = section.settings %}
{% set produtos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
{% set kit = s.link ? null : produtos | first %}
{% for p in produtos %}{% if s.link and ((s.link | trim('/')) ~ '/') in (p.url ~ '/') %}{% set kit = p %}{% endif %}{% endfor %}
{% if kit %}{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: kit } %}{% endset %}{% set pix = pix | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas', peca: kit } %}{% endset %}{% set vezes = vezes | trim %}{% endif %}
{# Sem texto no editor, vale o nome do produto: "Kit Ultimate Geek: 5 camisetas oversized" vira título e texto #}
{% set partes = kit ? kit.name | split(':') : [] %}
{% set titulo = s.titulo ? s.titulo : (partes[0] | default('Kits da NBG') | trim) %}
{% set texto = s.texto ? s.texto : ((partes | length > 1 ? (partes[1] | trim) ~ '. ' : '') ~ 'Você escolhe as estampas e os tamanhos.') %}
<div class="nbg">
  <section class="n-sec n-kit" id="kit">
    <div class="n-wrap">
      <div class="n-kit-img" data-rev="moldura"><img src="{% if kit.featured_image and not s.imagem %}{{ kit.featured_image | product_image_url('1080p') }}{% else %}{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.imagem, arquivo: 'foto-kit.webp' } %}{% endif %}" alt="{{ titulo }}" loading="lazy" decoding="async" width="900" height="765"></div>
      <div>
        <span class="n-kicker n-micro n-kicker-am" data-rev>Kit</span>
        <h2 class="n-display" data-rev="titulo">{{ titulo }}</h2>
        <p data-rev>{{ texto }}</p>
        {% if kit and kit.display_price %}
          <div class="n-price-block" data-rev><div class="n-price-main n-tabular">{% include 'snippets/nbg/dinheiro.tpl' with { valor: kit.price } %}</div>{% if pix > 0 %}<div class="n-price-pix"><div class="n-v n-tabular">{% include 'snippets/nbg/dinheiro.tpl' with { valor: (kit.price * (100 - pix) / 100) | round } %} no Pix</div><div class="n-l">{{ pix }}% OFF no Pix</div></div>{% endif %}</div>
          {% if vezes > 0 %}<div class="n-installments n-tabular" data-rev>ou {{ vezes }}x de {% include 'snippets/nbg/dinheiro.tpl' with { valor: (kit.price / vezes) | round } %} sem juros</div>{% endif %}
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
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título (vazio usa o nome do produto)", "default": "" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto (vazio usa o que vem depois de : no nome)", "default": "" },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Foto (vazio usa a do produto)" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Link do kit (se ele estiver na lista, o preço aparece)" }
  ],
  "presets": [{ "name": "NBG · Kit" }]
}
{% endschema %}
