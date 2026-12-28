{# Card do catálogo, da busca e dos relacionados.
   Etiquetas (tags) do produto que mudam o visual:
   cor-F5B800        fundo colorido, com a peça recortada
   serie-Mortal Kombat   linha de cima do card
   selo-Drop 01          selo amarelo #}
{% set cor = '' %}{% set serie = produto.category.name %}{% set selo = '' %}
{% for tag in produto.tags %}
  {% if tag | slice(0, 4) == 'cor-' %}{% set cor = '#' ~ (tag | slice(4)) %}{% endif %}
  {% if tag | slice(0, 6) == 'serie-' %}{% set serie = tag | slice(6) %}{% endif %}
  {% if tag | slice(0, 5) == 'selo-' %}{% set selo = tag | slice(5) %}{% endif %}
{% endfor %}
{% set disponivel = produto.available is defined ? produto.available : true %}
{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: produto } %}{% endset %}{% set pix = pix | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas', peca: produto } %}{% endset %}{% set vezes = vezes | trim %}
<article class="n-pcard" data-rev="carta" data-nbg-compra {% include 'snippets/nbg/compra-dados.tpl' with { produto: produto } %}>
  <a class="n-pcard-media {{ cor ? 'n-cutout' : 'n-photo' }}" href="{{ produto.url }}" data-nbg-peca{% if cor %} style="background:{{ cor }}"{% endif %}>
    <span class="n-pcard-tags">
      {% if selo %}<span class="n-tag n-micro">{{ selo }}</span>{% endif %}
      {% if not disponivel %}<span class="n-tag n-ink n-micro">Esgotado</span>{% elseif settings.nbg_selo_card | default('Estampa A2') and selo %}<span class="n-tag n-ink n-micro n-so-desk">{{ settings.nbg_selo_card | default('Estampa A2') }}</span>{% endif %}
    </span>
    <img src="{{ produto.featured_image | product_image_url('large') }}" alt="{{ produto.featured_image.alt | default(produto.name) }}" loading="lazy" decoding="async" width="480" height="600">
    {% if not cor and produto.images_count > 1 %}
      <img class="n-verso" src="{{ (produto.other_images | first) | product_image_url('large') }}" alt="" loading="lazy" decoding="async" width="480" height="600">
    {% endif %}
    {{ component('nubesdk-slot', { type: 'product_grid_item_image' }) }}
  </a>
  <div class="n-pcard-body">
    <div class="n-pcard-series">{{ serie }}</div>
    {{ component('nubesdk-slot', { type: 'before_product_grid_item_name' }) }}
    <h3 class="n-pcard-name"><a href="{{ produto.url }}">{{ produto.name }}</a></h3>
    {{ component('nubesdk-slot', { type: 'after_product_grid_item_name' }) }}{{ component('nubesdk-slot', { type: 'before_product_grid_item_price' }) }}
    {% if produto.display_price %}
      <div class="n-pcard-price n-tabular"><strong data-preco>{% include 'snippets/nbg/dinheiro.tpl' with { valor: produto.price } %}</strong><s data-preco-antes{% if not (produto.compare_at_price > produto.price) %} hidden{% endif %}>{% if produto.compare_at_price > produto.price %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: produto.compare_at_price } %}{% endif %}</s>{% if vezes > 0 %}<span class="n-so-desk"><span data-vezes>{{ vezes }}</span>x <span data-parcela>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (produto.price / vezes) | round } %}</span></span>{% endif %}</div>
      {% if pix > 0 %}<div class="n-pcard-pix n-tabular"><span data-pix>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (produto.price * (100 - pix) / 100) | round } %}</span> no Pix · {{ pix }}% OFF</div>{% endif %}
    {% endif %}
    {{ component('nubesdk-slot', { type: 'after_product_grid_item_price' }) }}
    <div class="n-pcard-sizes" role="group" aria-label="Tamanhos de {{ produto.name }}">{% include 'snippets/nbg/tamanhos.tpl' with { produto: produto, classe: 'n-sz' } %}</div>
    <div class="n-pcard-cta">
      {% if disponivel %}
        <a class="n-btn n-btn-buy n-pixel-step" href="{{ produto.url }}" data-nbg-add role="button"><span>Adicionar<span class="n-so-desk"> à sacola</span></span></a>
      {% else %}
        <a class="n-btn n-btn-ghost" href="{{ produto.url }}">Ver a peça</a>
      {% endif %}
    </div>
  </div>
</article>
