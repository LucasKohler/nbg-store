{% set s = section.settings %}
{% set produtos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
{% set primeiro = section.blocks | first %}
{% set f = primeiro.settings %}
{% set destaque = null %}
{# O endereço é comparado inteiro, entre barras: scorpion não pode casar com scorpion-premium #}
{% set barra = '/' %}
{% for p in produtos %}{% if f.link and ((barra ~ (f.link | trim('/')) ~ '/') in (p.url ~ '/') or (barra ~ (p.url | trim('/')) ~ '/') in (f.link ~ '/')) %}{% set destaque = p %}{% endif %}{% endfor %}
<div class="nbg n-home-lutadores" data-nbg-lutadores>
  <section class="n-hero" id="n-lutador-{{ section.id }}" role="tabpanel" aria-label="Peça em destaque">
    <div class="n-hero-tags n-so-cel">{% if s.selo1 %}<span class="n-tag n-micro">{{ s.selo1 }}</span>{% endif %}{% if s.selo2 %}<span class="n-tag n-cyan n-micro">{{ s.selo2 }}</span>{% endif %}</div>
    <div class="n-hero-copy" data-nbg-compra data-hero-compra {% if destaque %}{% include 'snippets/nbg/compra-dados.tpl' with { produto: destaque } %}{% endif %}>
      <div class="n-hero-tags n-so-desk">{% if s.selo1 %}<span class="n-tag n-micro">{{ s.selo1 }}</span>{% endif %}{% if s.selo2 %}<span class="n-tag n-cyan n-micro">{{ s.selo2 }}</span>{% endif %}</div>
      <h1 class="n-display"><span class="n-hero-series" data-hero="serie">{{ f.serie }} · Oversized</span><b data-hero="nome" style="--l:{{ f.nome | length > 7 ? f.nome | length : 7 }}">{{ f.nome }}</b></h1>
      <p class="n-hero-sub">{{ s.texto }}</p>
      <div data-hero="precos"{% if not destaque %} hidden{% endif %}>
        <div class="n-price-block" data-hero-valor{% if destaque and not destaque.display_price %} hidden{% endif %}>
          <div class="n-price-main n-tabular" data-preco>{% if destaque %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: destaque.price } %}{% endif %}</div>
          <div class="n-price-pix"><div class="n-v n-tabular"><span data-pix>{% if destaque %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: (destaque.price * (100 - (settings.nbg_pix | default(5))) / 100) | round } %}{% endif %}</span> no Pix</div><div class="n-l">{{ settings.nbg_pix | default(5) }}% OFF no Pix</div></div>
        </div>
        <div class="n-installments n-tabular" data-hero-valor{% if destaque and not destaque.display_price %} hidden{% endif %}>ou {{ settings.nbg_parcelas | default(3) }}x de <span data-parcela>{% if destaque %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: (destaque.price / (settings.nbg_parcelas | default(3))) | round } %}{% endif %}</span> sem juros no cartão</div>
        <div class="n-hero-sizes">
          <div class="n-lbl"><span>Tamanho</span><a href="{{ s.link_medidas ? s.link_medidas : store.contact_url ~ '#medidas' }}">Ver tabela de medidas</a></div>
          <div class="n-sizes" role="group" aria-label="Tamanhos" data-hero="tamanhos">{% if destaque %}{% include 'snippets/nbg/tamanhos.tpl' with { produto: destaque, classe: 'n-size' } %}{% endif %}</div>
        </div>
      </div>
      <div class="n-hero-cta"><a class="n-btn n-btn-buy n-pixel-step" href="{{ destaque ? destaque.url : (f.link ? f.link : store.products_url) }}" {% if destaque %}data-nbg-add {% endif %}data-pede-tamanho data-hero="botao" role="button">{{ destaque ? 'Escolher tamanho →' : 'Ver a peça →' }}</a></div>
      <div class="n-hero-ship"><span>✓ 1ª troca grátis</span><span>✓ Envio rastreado</span><span>✓ Frete grátis Sul/Sudeste acima de R$ {{ settings.nbg_frete_perto | default(250) }}</span></div>
    </div>
    <div class="n-hero-visual" style="background:{{ f.cor }}" data-hero="visual">
      <div class="n-hero-golpe" aria-hidden="true" data-hero="golpe"></div>
      <div class="n-hero-giant n-display{{ f.nome | length > 7 ? ' n-small' : '' }}" style="color:{{ f.letra }}" aria-hidden="true" data-hero="gigante">{{ f.nome }}</div>
      <div class="n-hero-peca" data-hero="peca"><img class="n-hero-cutout" src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: f.imagem, arquivo: f.arquivo } %}" alt="Camiseta oversized {{ f.nome }}, vista de costas" fetchpriority="high" width="800" height="800" data-hero="img"></div>
      <div class="n-hero-chip"><b>{{ s.ficha_titulo }}</b><span>{{ s.ficha_texto }}</span></div>
    </div>
  </section>
  <section class="n-roster" aria-label="{{ s.titulo }}">
    <div class="n-roster-head"><h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2><p class="n-so-desk">Clique no personagem para ver a peça em destaque</p><span class="n-so-cel">deslize →</span></div>
    <div class="n-roster-bar" role="tablist" aria-label="{{ s.titulo }}">
      {% for block in section.blocks %}
        {% set produto = null %}
        {% for p in produtos %}{% if block.settings.link and ((barra ~ (block.settings.link | trim('/')) ~ '/') in (p.url ~ '/') or (barra ~ (p.url | trim('/')) ~ '/') in (block.settings.link ~ '/')) %}{% set produto = p %}{% endif %}{% endfor %}
        {% include 'blocks/' ~ block.type ~ '.tpl' with { block: block, produto: produto, ordem: loop.index0, secao: section.id } %}
      {% endfor %}
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Escolha seu lutador",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["home"] },
  "blocks": [{ "type": "nbg-lutador", "limit": 10 }],
  "settings": [
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Produtos dos lutadores" },
    { "type": "setting", "setting_type": "text", "id": "selo1", "label": "Selo amarelo", "default": "Drop 01" },
    { "type": "setting", "setting_type": "text", "id": "selo2", "label": "Selo ciano", "default": "Estampa A2" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "Camiseta oversized em algodão encorpado com estampa gigante A2 nas costas." },
    { "type": "setting", "setting_type": "text", "id": "ficha_titulo", "label": "Ficha sobre a foto: título", "default": "Estampa gigante A2" },
    { "type": "setting", "setting_type": "text", "id": "ficha_texto", "label": "Ficha sobre a foto: texto", "default": "Arte nas costas · confecção própria" },
    { "type": "setting", "setting_type": "url", "id": "link_medidas", "label": "Página da tabela de medidas (vazio usa a de contato)" },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título da barra", "default": "Escolha seu lutador" }
  ],
  "presets": [{ "name": "NBG · Escolha seu lutador", "blocks": [{ "type": "nbg-lutador" }] }]
}
{% endschema %}
