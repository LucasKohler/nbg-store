{% set s = section.settings %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-texto' } %}{% endset %}{% set combo = combo | trim %}{% set faixas %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-faixas' } %}{% endset %}{% set faixas = faixas | trim %}
{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete' } %}{% endset %}{% set frete = frete | trim %}{% set frete_valor %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor' } %}{% endset %}{% set frete_valor = frete_valor | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas' } %}{% endset %}{% set vezes = vezes | trim %}
{% set itens = cart.items_count | default(0) %}
{% set promocoes = cart.promotional_discount.promotions_applied %}
{% set sugestoes = s.produtos.products is defined ? s.produtos.products : s.produtos %}
<div class="nbg n-in n-p-carrinho" id="shoppingCartPage" data-minimum="{{ (settings.cart_minimum_value | default(0)) * 100 }}" data-store="cart-page" data-nbg-carrinho>
  {% include 'snippets/nbg/migalhas.tpl' with { atual: 'Sua sacola' } %}
  <section class="n-page-banner">
    <div class="n-wrap">
      <div>
        <span class="n-tag n-micro n-so-desk" data-rev>Checkout rápido · Nuvem Pago</span>
        {% if combo %}<span class="n-tag n-micro n-so-cel" data-combo-selo data-ativo="⚡ Desconto ativo" data-inativo="⚡ {{ combo }}">⚡ {{ promocoes ? 'Desconto ativo' : combo }}</span>{% endif %}
        <h1 class="n-display" data-rev="titulo">Sua sacola</h1>
        {% if combo %}<p class="n-so-desk" data-rev>{{ faixas }}. O desconto entra sozinho.</p>{% endif %}
      </div>
      {% if itens > 0 and combo %}<div class="n-selo-combo n-so-desk" data-combo-selo data-ativo="⚡ Desconto ativo" data-inativo="⚡ {{ combo }}">⚡ {{ promocoes ? 'Desconto ativo' : combo }}</div>{% endif %}
    </div>
  </section>
  <div class="n-cart-wrap">
    {% if cart.items %}
    {# valores que o store.js e o ls.js da Nuvemshop leem #}
    <div hidden><span id="store-curr">{{ cart.currency | default('BRL') }}</span><div class="js-subtotal-price subtotal-price hidden" data-priceraw="{{ cart.subtotal }}"></div><div class="total-price hidden" data-priceraw="{{ cart.total }}"></div></div>
    <form class="n-wrap n-cart-grid" action="{{ store.cart_url }}" method="post" data-store="cart-form" data-component="cart">
      <div>
        {% if frete > 0 %}<div class="n-meter-box" data-nbg-frete-meta data-centavos="{{ cart.total }}">
          <div class="n-meter-row"><span>🚚 Frete grátis<span class="n-so-desk"> acima de {{ frete_valor }}</span></span><span class="n-tabular n-falta" data-falta role="status"></span></div>
          <div class="n-bar"><i data-barra-frete style="width:0"></i></div>
          <div class="n-meter-nota">Vale para o envio econômico.</div>
        </div>{% endif %}
        <div class="js-ajax-cart-list" data-nbg-itens>
          {{ component('nubesdk-slot', { type: 'before_line_items' }) }}
          {% for item in cart.items %}
          <div class="n-citem js-cart-item" data-item-id="{{ item.id }}" data-store="cart-item-{{ item.product.id }}" data-confirm-remove="Remover esta peça da sacola?">
            {{ component('nubesdk-slot', { type: 'before_line_item' }) }}
            {% set cor = '' %}{% for tag in item.product.tags %}{% if tag | slice(0, 4) == 'cor-' %}{% set cor = '#' ~ (tag | slice(4)) %}{% endif %}{% endfor %}
            <a class="n-citem-img{{ cor ? '' : ' n-photo' }}" href="{{ item.url }}"{% if cor %} style="background:{{ cor }}"{% endif %}><img src="{{ item.featured_image | product_image_url('small') }}" alt="{{ item.short_name }}" width="100" height="125"></a>
            <div class="n-citem-info">
              {% if item.product.category.name %}<div class="n-micro n-citem-serie">{{ item.product.category.name }}</div>{% endif %}
              <a class="n-citem-nome" href="{{ item.url }}">{{ item.short_name }}</a>
              {% if item.short_variant_name %}<div class="n-citem-var">{{ item.short_variant_name }}</div>{% endif %}
              {% if not item.is_gift %}
              <div class="n-citem-acoes js-quantity">
                <div class="n-qty"><button type="button" class="js-cart-quantity-minus" aria-label="Diminuir {{ item.short_name }}">−</button><input type="number" name="quantity[{{ item.id }}]" value="{{ item.quantity }}" min="0" inputmode="numeric" class="js-cart-quantity-input n-tabular" data-item-id="{{ item.id }}" aria-label="Quantidade de {{ item.short_name }}"><button type="button" class="js-cart-quantity-plus" aria-label="Aumentar {{ item.short_name }}">+</button></div>
                <button type="button" class="n-remover js-cart-item-remove" aria-label="Remover {{ item.short_name }}">Remover</button>
              </div>
              {% endif %}
            </div>
            <div class="n-citem-preco n-tabular">
              {% if item.is_gift %}<strong>Presente</strong>{% else %}
              {% if item.compare_at_price_subtotal > item.subtotal %}<s>{% include 'snippets/nbg/dinheiro.tpl' with { valor: item.compare_at_price_subtotal } %}</s>{% endif %}
              <strong class="js-cart-item-subtotal" data-line-item-id="{{ item.id }}">{% include 'snippets/nbg/dinheiro.tpl' with { valor: item.subtotal } %}</strong>
              {% endif %}
            </div>
          </div>
          {% endfor %}
          {{ component('nubesdk-slot', { type: 'after_line_items' }) }}
        </div>
        <div id="error-ajax-stock" class="n-erro" role="alert" style="display:none">Não há mais estoque desta peça para adicionar.</div>
        {% if sugestoes %}
        <div class="n-upsell" data-rev>
          <span class="n-tag n-cyan n-micro">Aumente o combo</span><h2 class="n-display">{{ s.titulo_sugestao }}</h2>
          <div class="n-up-grid">
            {% for produto in sugestoes | take(2) %}
            <div class="n-up-card" data-nbg-compra {% include 'snippets/nbg/compra-dados.tpl' with { produto: produto } %}>
              <a href="{{ produto.url }}" data-nbg-peca><img src="{{ produto.featured_image | product_image_url('small') }}" alt="{{ produto.name }}" loading="lazy" width="64" height="78"></a>
              <div><b>{{ produto.name }}</b><span class="n-tabular">{% include 'snippets/nbg/dinheiro.tpl' with { valor: produto.price } %}</span><a class="n-btn n-btn-buy n-btn-sm" href="{{ produto.url }}" data-nbg-add role="button">+ Adicionar</a></div>
            </div>
            {% endfor %}
          </div>
        </div>
        {% endif %}
      </div>
      <aside class="n-summary" aria-label="Resumo do pedido">
        <h2 class="n-display">Resumo<span class="n-so-desk"> do pedido</span></h2>
        <div class="n-totais n-tabular">
          {{ component('cart-totals', { shipping_enabled: true, payment_discount_price_enabled: true, installments_enabled: false, container_classes: { subtotals: 'n-sum-line', totals: 'n-sum-total', totals_divider: 'n-escondido' }, text_classes: { subtotal: 'n-sum-rotulo', subtotals_prices: 'n-sum-valor', discounts_row: 'n-sum-line n-disc', discounts_price: 'n-sum-valor', shipping_costs: 'n-sum-line', total: 'n-sum-rotulo', total_price: 'n-sum-valor', payment_discount_price: 'n-sum-pix' } }) }}
        </div>
        <div class="n-cupom">
          {{ component('coupon-input', { svg_sprites: false, container_classes: { container: 'n-cupom-caixa', content: 'n-cupom-corpo', toggle: 'n-cupom-abre', toggle_label: 'n-cupom-rotulo', applied_row: 'n-cupom-ativo', applied_code: 'n-cupom-codigo', remove_button: 'n-remover', form: 'n-cupom-form', input_wrapper: 'n-cep-row', input: 'n-campo', apply_button: 'n-btn n-btn-ghost n-btn-sm', error: 'n-erro' } }) }}
        </div>
        {% if store.has_shipping %}<div class="n-ship-box js-shipping-calculator-container js-has-new-shipping"><div class="n-rotulo">Frete e prazo</div>{% include 'snippets/nbg/frete.tpl' with { id: 'cart-shipping-container', variante: null } %}</div>{% endif %}
        {{ component('nubesdk-slot', { type: 'after_cart_summary' }) }}{{ component('nubesdk-slot', { type: 'before_go_to_checkout' }) }}
        <div class="js-ajax-cart-submit"{% if not cart.checkout_enabled %} style="display:none"{% endif %}><button type="submit" id="go-to-checkout" name="go_to_checkout" value="1" class="n-btn n-btn-buy n-pixel-step n-finalizar">Finalizar compra segura →</button></div>
        <div class="js-ajax-cart-minimum n-erro"{% if cart.checkout_enabled %} style="display:none"{% endif %}>Sua sacola ainda não chegou ao valor mínimo de compra da loja.</div>
        {{ component('nubesdk-slot', { type: 'after_go_to_checkout' }) }}
        <div class="n-aviso-zap">Ao informar seu telefone, você concorda em receber mensagens da {{ store.name }} pelo WhatsApp sobre seu pedido e ofertas.</div>
        <div class="n-seguro">Checkout protegido Nuvem Pago · Pix instantâneo{{ vezes > 0 ? ' ou ' ~ vezes ~ 'x sem juros' : '' }}</div>
      </aside>
    </form>
    {% else %}
    <div class="n-wrap"><div class="n-vazio"><div class="n-vazio-peca" aria-hidden="true"><img src="{{ 'images/nbg/recorte-scorpion.webp' | static_url }}" alt=""></div><h2 class="n-display">Sacola vazia. Escolha seu personagem.</h2>{% if combo %}<p>{{ combo }}.</p>{% endif %}<a class="n-btn n-btn-buy n-pixel-step" href="{{ store.products_url }}">Ver as camisetas</a></div></div>
    {% endif %}
  </div>
  {% include 'snippets/nbg/garantias.tpl' %}
</div>
{% schema %}
{
  "name": "NBG · Sacola",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["cart"] },
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo_sugestao", "label": "Título das sugestões", "default": "Adicione mais 1 peça" },
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Sugestões (mostra 2)" }
  ]
}
{% endschema %}
