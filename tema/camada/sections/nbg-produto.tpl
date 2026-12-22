{% set s = section.settings %}
{% set cor = '' %}{% set serie = product.category.name %}{% set selo = '' %}
{% for tag in product.tags %}
  {% if tag | slice(0, 4) == 'cor-' %}{% set cor = '#' ~ (tag | slice(4)) %}{% endif %}
  {% if tag | slice(0, 6) == 'serie-' %}{% set serie = tag | slice(6) %}{% endif %}
  {% if tag | slice(0, 5) == 'selo-' %}{% set selo = tag | slice(5) %}{% endif %}
{% endfor %}
{% set palavra = product.name | lower | split('camisetas') | join('') | split('camiseta') | join('') | split('oversized') | join('') | trim %}
{# Selo, resumo e detalhes descrevem a oversized; as outras peças usam só a descrição delas #}
{% set oversized = 'oversized' in product.name | lower or 'ovesized' in product.name | lower %}
{% set medidas %}{% include 'snippets/nbg/medidas-da-peca.tpl' with { peca: product } %}{% endset %}{% set medidas = medidas | trim %}
{% if not medidas and oversized %}{% set medidas = s.medidas %}{% endif %}
{% set variante = product.selected_or_first_available_variant %}
{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: product } %}{% endset %}{% set pix = pix | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas', peca: product } %}{% endset %}{% set vezes = vezes | trim %}{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor' } %}{% endset %}{% set frete = frete | trim %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo', peca: product } %}{% endset %}{% set combo = combo | trim %}{% set faixas_texto %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-faixas', peca: product } %}{% endset %}{% set faixas_texto = faixas_texto | trim %}
{% set pct = 0 %}{% for faixa in combo | split(',') %}{% set f = faixa | split(':') %}{% if f[1] * 1 > pct %}{% set pct = f[1] * 1 %}{% endif %}{% endfor %}
<div class="nbg n-in n-p-produto">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: product.name } %}
  <div class="n-pdp">
    <div class="n-wrap">
      <div class="n-pdp-grid js-shipping-calculator-container js-has-new-shipping" data-nbg-compra data-nbg-produto {% include 'snippets/nbg/compra-dados.tpl' with { produto: product } %}>
        <div class="n-gal{{ product.images_count > 1 ? '' : ' n-gal-uma' }}" data-nbg-galeria>
          {% if product.images_count > 1 %}
          <div class="n-thumbs">
            {% for imagem in product.images %}
              <button type="button" class="n-thumb{{ loop.first ? ' n-on' : '' }}" data-img="{{ imagem | product_image_url('1080p') }}" data-id="{{ imagem.id }}" data-recorte="{{ loop.first and cor ? 1 : 0 }}" aria-label="Ver foto {{ loop.index }}"{% if loop.first %} aria-current="true"{% endif %}><img src="{{ imagem | product_image_url('small') }}" alt="{{ imagem.alt }}" loading="lazy" width="92" height="115"></button>
            {% endfor %}
          </div>
          {% endif %}
          <div class="n-stage{{ cor ? '' : ' n-photo' }}"{% if cor %} style="background:{{ cor }}" data-cor="{{ cor }}"{% endif %} data-nbg-palco>
            <div class="n-stage-tags">{% if selo %}<span class="n-tag n-micro">{{ selo }}</span>{% endif %}{% if s.selo and oversized %}<span class="n-tag n-ink n-micro">{{ s.selo }}</span>{% endif %}</div>
            <div class="n-stage-giant n-display" aria-hidden="true">{{ palavra }}</div>
            <img src="{{ product.featured_image | product_image_url('1080p') }}" alt="{{ product.featured_image.alt | default(product.name) }}" width="864" height="1080" fetchpriority="high" data-nbg-foto>
            {{ component('nubesdk-slot', { type: 'product_detail_image' }) }}
          </div>
        </div>
        <div class="n-buybox">
          <div class="n-buy-linha"><span class="n-micro n-buy-serie">{{ serie }}</span>{% if product.sku %}<span class="n-micro n-buy-sku n-so-desk">SKU <span data-sku>{{ product.sku }}</span></span>{% endif %}</div>
          {{ component('nubesdk-slot', { type: 'before_product_detail_name' }) }}
          <h1 class="n-display n-pdp-title" data-rev="titulo">{{ product.name }}</h1>
          {{ component('nubesdk-slot', { type: 'after_product_detail_name' }) }}{{ component('nubesdk-slot', { type: 'before_product_detail_price' }) }}
          {% if s.resumo and oversized %}<p class="n-buy-resumo n-so-desk">{{ s.resumo }}</p>{% endif %}
          {% if product.display_price %}
          <div class="n-pdp-price-box n-tabular">
            <div><div class="n-pdp-price js-price-display" data-preco data-product-price="{{ product.price }}">{% include 'snippets/nbg/dinheiro.tpl' with { valor: product.price } %}</div><s data-preco-antes{% if not (product.compare_at_price > product.price) %} hidden{% endif %}>{% if product.compare_at_price > product.price %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: product.compare_at_price } %}{% endif %}</s>{% if vezes > 0 %}<div class="n-pdp-parc">em até <span data-vezes>{{ vezes }}</span>x de <span data-parcela>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (product.price / vezes) | round } %}</span> sem juros</div>{% endif %}</div>
            {% if pix > 0 %}<div class="n-pdp-pix-l"><div class="n-pdp-pix" data-pix>{% include 'snippets/nbg/dinheiro.tpl' with { valor: (product.price * (100 - pix) / 100) | round } %}</div><div class="n-micro">{{ pix }}% OFF no Pix</div></div>{% endif %}
          </div>
          {% endif %}
          {{ component('nubesdk-slot', { type: 'after_product_detail_price' }) }}
          {% for variacao in product.variations %}
            {% set indice = loop.index0 %}{% set tam = 'tamanho' in variacao.name | lower %}
            {% if variacao.options | length > 1 %}
            <div class="n-variacao" data-variacao="{{ indice }}">
              <div class="n-size-head"><span class="n-rotulo">{{ variacao.name }}: <b data-escolhido>escolha</b></span>{% if tam and medidas %}<a href="#guia-medidas">Tabela de medidas</a>{% endif %}</div>
              <div class="n-size-grid{{ tam ? '' : ' n-livre' }}" role="group" aria-label="{{ variacao.name }}">
                {% for opcao in variacao.options %}<button type="button" class="n-szb" data-v="{{ indice }}" data-opcao="{{ opcao.name }}" aria-pressed="false">{{ opcao.name }}</button>{% endfor %}
              </div>
            </div>
            {% endif %}
          {% endfor %}
          <p class="n-erro" data-nbg-aviso role="alert" hidden></p>
          {{ component('nubesdk-slot', { type: 'before_product_detail_add_to_cart' }) }}
          <div class="n-qty-row" data-nbg-linha-compra>
            <div class="n-qty" role="group" aria-label="Quantidade"><button type="button" data-qtd="-1" aria-label="Diminuir">−</button><span class="n-tabular" data-qtd-valor aria-live="polite">1</span><button type="button" data-qtd="1" aria-label="Aumentar">+</button></div>
            <button type="button" class="n-btn n-btn-buy n-pixel-step" data-nbg-add{% if product.available is defined and not product.available %} disabled{% endif %}>{{ product.available is defined and not product.available ? 'Esgotado' : 'Adicionar à sacola' }}</button>
          </div>
          {{ component('nubesdk-slot', { type: 'after_product_detail_add_to_cart' }) }}
          {% if faixas_texto %}<div class="n-combo-alert"><span>⚡ {{ faixas_texto }}</span>{% if pct > 0 and product.display_price %}<span class="n-tabular">até <span data-combo-peca="{{ pct }}">{% include 'snippets/nbg/dinheiro.tpl' with { valor: (product.price * (100 - pct) / 100) | round } %}</span>/peça</span>{% endif %}</div>{% endif %}
          {% if settings.nbg_cashback %}<div class="n-combo-alert"><span>💰 {{ settings.nbg_cashback }}</span></div>{% endif %}
          {% if store.has_shipping %}
          <div class="n-ship-box"><div class="n-rotulo">Calcular frete e prazo</div>
            {% include 'snippets/nbg/frete.tpl' with { id: 'product-shipping-container', variante: variante.id } %}
            {% if frete %}<p class="n-frete-nota">Frete grátis econômico em compras <b>acima de {{ frete }}</b>.</p>{% endif %}
          </div>
          {% endif %}
        </div>
      </div>
      <div class="n-specs" id="guia-medidas">
        <div class="n-spec-card" data-rev>
          <span class="n-tag n-micro">Detalhes da peça</span>
          <h2 class="n-display">{{ s.detalhes_titulo }}</h2>
          {# Tira só os parágrafos vazios que o editor da loja deixa entre as linhas #}
          {% if product.description %}<div class="n-texto">{% for trecho in product.description | split('</p>') %}{% set limpo = trecho | trim %}{% set so_texto = limpo | striptags | split('&nbsp;') | join('') | split(' ') | join('') | trim %}{% if so_texto or limpo | slice(0, 2) != '<p' or '<img' in limpo or '<iframe' in limpo or '<video' in limpo %}{{ trecho | raw }}{% if not loop.last %}</p>{% endif %}{% endif %}{% endfor %}</div>{% endif %}
          {{ component('nubesdk-slot', { type: 'after_product_description' }) }}
          {% if oversized %}<ul class="n-spec-list">
            {% for linha in s.detalhes | split('|') %}{% set partes = linha | split(':') %}<li><b aria-hidden="true">•</b><span><b>{{ partes[0] | trim }}:</b>{{ partes[1] }}</span></li>{% endfor %}
          </ul>{% endif %}
        </div>
        {% if medidas %}
        <div class="n-spec-card" data-rev>
          <span class="n-tag n-cyan n-micro">Guia de medidas</span>
          <h2 class="n-display">{{ s.medidas_titulo }}</h2>
          <p class="n-nota">Compare com uma camiseta sua esticada em superfície plana. Variação de até 2 cm.</p>
          {% include 'snippets/nbg/medidas.tpl' with { linhas: medidas } %}
        </div>
        {% endif %}
      </div>
    </div>
  </div>
  <div class="n-compra-fixa" data-nbg-fixa hidden><div><b>{{ product.name }}</b><span class="n-tabular" data-preco-fixo>{% if product.display_price %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: product.price } %}{% endif %}</span></div><button type="button" class="n-btn n-btn-buy n-pixel-step">Adicionar</button></div>
</div>
{% schema %}
{
  "name": "NBG · Produto",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["product"] },
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "selo", "label": "Selo sobre a foto", "default": "Estampa A2" },
    { "type": "setting", "setting_type": "text", "id": "resumo", "label": "Resumo abaixo do nome", "default": "Estampa gigante A2 nas costas com toque macio + frente minimalista. Algodão 100% encorpado de confecção própria no RJ." },
    { "type": "setting", "setting_type": "text", "id": "detalhes_titulo", "label": "Detalhes: título", "default": "Feita pra durar" },
    { "type": "setting", "setting_type": "text", "id": "detalhes", "label": "Detalhes (título: texto | título: texto)", "default": "Malha encorpada: 100% algodão fio 30.1 penteado, toque macio e estrutura firme que não deforma. | Gola canelada 3cm: acabamento reforçado ombro a ombro, sem esgarçar após lavagens. | Estampa gigante A2: arte nas costas em alta definição + frente limpa com detalhe discreto. | Modelagem Oversized real: ombro deslocado e caimento solto do P ao G3. | Produção própria no RJ: cada peça passa por revisão manual em Nova Iguaçu antes do envio." },
    { "type": "setting", "setting_type": "text", "id": "medidas_titulo", "label": "Medidas: título", "default": "Tabela de medidas" },
    { "type": "setting", "setting_type": "text", "id": "medidas", "label": "Medidas da oversized em cm, quando a descrição não traz (tamanho largura comprimento manga; ...)", "default": "P 55 74 24; M 58 77 25; G 61 80 26; GG 64 83 27; G1 68 86 28" }
  ]
}
{% endschema %}
