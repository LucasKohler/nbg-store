{# Card grande da página inicial (Lançamentos). Parâmetros: produto, selo, frete #}
{% set disponivel = produto.available is defined ? produto.available : true %}
{% set selo = '' %}
{% for tag in produto.tags %}{% if tag | slice(0, 5) == 'selo-' %}{% set selo = tag | slice(5) %}{% endif %}{% endfor %}
<article class="n-card" data-rev="carta" data-nbg-compra {% include 'snippets/nbg/compra-dados.tpl' with { produto: produto } %}>
  <a class="n-card-img" href="{{ produto.url }}" data-nbg-peca>
    <img src="{{ produto.featured_image | product_image_url('large') }}" alt="{{ produto.featured_image.alt | default(produto.name) }}" loading="lazy" decoding="async" width="480" height="600">
    {% if produto.images_count > 1 %}<img class="n-verso" src="{{ (produto.other_images | first) | product_image_url('large') }}" alt="" loading="lazy" decoding="async" width="480" height="600">{% endif %}
    {% if selo %}<span class="n-badge n-micro{{ 'cole' in selo | lower ? ' n-dark' : '' }}">{{ selo }}</span>{% endif %}
  </a>
  <div class="n-card-body">
    <span class="n-card-cat">{{ produto.category.name }}</span>
    {{ component('nubesdk-slot', { type: 'before_product_grid_item_name' }) }}
    <h3 class="n-card-name"><a href="{{ produto.url }}">{{ produto.name }}</a></h3>
    {{ component('nubesdk-slot', { type: 'after_product_grid_item_name' }) }}{{ component('nubesdk-slot', { type: 'before_product_grid_item_price' }) }}
    {% if produto.display_price %}
      <div class="n-card-price"><span class="n-p n-tabular" data-preco>{% include 'snippets/nbg/dinheiro.tpl' with { valor: produto.price } %}</span><span class="n-pix n-tabular"><i data-pix>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (produto.price * (100 - (settings.nbg_pix | default(5))) / 100) | round } %}</i> no Pix</span></div>
      <div class="n-card-inst n-tabular">{{ settings.nbg_parcelas | default(3) }}x de <span data-parcela>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (produto.price / (settings.nbg_parcelas | default(3))) | round } %}</span> sem juros</div>
    {% endif %}
    {{ component('nubesdk-slot', { type: 'after_product_grid_item_price' }) }}
    <div class="n-sizes" role="group" aria-label="Tamanhos de {{ produto.name }}">{% include 'snippets/nbg/tamanhos.tpl' with { produto: produto, classe: 'n-size' } %}</div>
    {% if disponivel %}
      <a class="n-btn n-btn-buy n-pixel-step" href="{{ produto.url }}" data-nbg-add data-pede-tamanho role="button">Escolher tamanho</a>
    {% else %}
      <a class="n-btn n-btn-ghost" href="{{ produto.url }}">Esgotado · ver a peça</a>
    {% endif %}
    {% if frete %}<div class="n-card-ship">{{ frete }}</div>{% endif %}
  </div>
</article>
