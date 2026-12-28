{% set s = section.settings %}
{% set produtos = s.produtos.products is defined ? s.produtos.products : s.produtos %}
{% set barra = '/' %}
{# O endereço é comparado inteiro, entre barras: scorpion não pode casar com scorpion-premium #}
{% set lutas = [] %}
{% if s.automatico and produtos | length > 0 %}
  {# Os produtos da categoria, na ordem dela. O bloco com o link do produto dá o recorte, a cor e o nome curto #}
  {% set cores = ['#F5B800', '#E0281E', '#08775A', '#1766C2', '#7A35D8'] %}
  {% for p in produtos | take(10) %}
    {% set visual = null %}{% for block in section.blocks %}{% if block.settings.link and ((barra ~ (block.settings.link | trim('/')) ~ '/') in (p.url ~ '/') or (barra ~ (p.url | trim('/')) ~ '/') in (block.settings.link ~ '/')) %}{% set visual = block %}{% endif %}{% endfor %}
    {% set partes = p.name | split(' - ') %}
    {% set nome = partes[0] ~ ' ' %}{% for sobra in ['Camiseta ', 'CAMISETA ', 'Camisa ', 'CAMISA ', 'Oversized ', 'OVERSIZED ', 'Ovesized '] %}{% set nome = nome | split(sobra) | join('') %}{% endfor %}{% set nome = nome | trim %}
    {# "Camiseta Oversized Scorpion - Mortal Kombat" ou "Camiseta Oversized - Scorpion - Mortal Kombat" #}
    {% set i = 1 %}{% if not nome and partes | length > 1 %}{% set nome = partes[1] | trim %}{% set i = 2 %}{% endif %}
    {% set serie = '' %}{% if partes | length > i %}{% set serie = partes[i] | trim %}{% elseif 'oversized' not in p.category.name | lower %}{% set serie = p.category.name %}{% endif %}
    {% set n = loop.index0 %}{% set cor = cores[n % 5] %}{% set letra = n % 5 == 0 ? '#140A17' : '#FFFFFF' %}
    {% if visual %}{% set cor = visual.settings.cor %}{% set letra = visual.settings.letra %}{% if visual.settings.nome %}{% set nome = visual.settings.nome %}{% endif %}{% if visual.settings.serie %}{% set serie = visual.settings.serie %}{% endif %}{% endif %}
    {% set lutas = lutas | merge([{ block: visual, produto: p, nome: nome, serie: serie, cor: cor, letra: letra, link: p.url, foto: visual ? 0 : 1 }]) %}
  {% endfor %}
{% else %}
  {% for block in section.blocks %}
    {% set v = block.settings %}
    {% set produto = null %}
    {% for p in produtos %}{% if v.link and ((barra ~ (v.link | trim('/')) ~ '/') in (p.url ~ '/') or (barra ~ (p.url | trim('/')) ~ '/') in (v.link ~ '/')) %}{% set produto = p %}{% endif %}{% endfor %}
    {% set lutas = lutas | merge([{ block: block, produto: produto, nome: v.nome, serie: v.serie, cor: v.cor, letra: v.letra, link: produto ? produto.url : (v.link ? v.link : store.products_url), foto: 0 }]) %}
  {% endfor %}
{% endif %}
{% set f = lutas | first %}
{% set destaque = f.produto %}
{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: destaque } %}{% endset %}{% set pix = pix | trim %}{% set pix_loja %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: null } %}{% endset %}{% set pix_loja = pix_loja | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas' } %}{% endset %}{% set vezes = vezes | trim %}{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-curto' } %}{% endset %}{% set frete = frete | trim %}{% if destaque %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas', peca: destaque } %}{% endset %}{% set vezes = vezes | trim %}{% endif %}
<div class="nbg n-home-lutadores" data-nbg-lutadores>
  <section class="n-hero" id="n-lutador-{{ section.id }}" role="tabpanel" aria-label="Peça em destaque">
    <div class="n-hero-tags n-so-cel">{% if s.selo1 %}<span class="n-tag n-micro">{{ s.selo1 }}</span>{% endif %}{% if s.selo2 %}<span class="n-tag n-cyan n-micro">{{ s.selo2 }}</span>{% endif %}</div>
    <div class="n-hero-copy" data-nbg-compra data-hero-compra {% if destaque %}{% include 'snippets/nbg/compra-dados.tpl' with { produto: destaque } %}{% endif %}>
      <div class="n-hero-tags n-so-desk">{% if s.selo1 %}<span class="n-tag n-micro">{{ s.selo1 }}</span>{% endif %}{% if s.selo2 %}<span class="n-tag n-cyan n-micro">{{ s.selo2 }}</span>{% endif %}</div>
      <h1 class="n-display"><span class="n-hero-series" data-hero="serie">{{ f.serie }}{{ not destaque or 'oversized' in destaque.name | lower or 'ovesized' in destaque.name | lower ? (f.serie ? ' · ' : '') ~ 'Oversized' : '' }}</span><b data-hero="nome" style="--l:{{ f.nome | length > 7 ? f.nome | length : 7 }}">{{ f.nome }}</b></h1>
      <p class="n-hero-sub">{{ s.texto }}</p>
      <div data-hero="precos"{% if not destaque %} hidden{% endif %}>
        <div class="n-price-block" data-hero-valor{% if destaque and not destaque.display_price %} hidden{% endif %}>
          <div class="n-price-main n-tabular" data-preco>{% if destaque %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: destaque.price } %}{% endif %}</div>
          {% if pix > 0 or pix_loja > 0 %}<div class="n-price-pix" data-linha-pix{% if pix == 0 %} hidden{% endif %}><div class="n-v n-tabular"><span data-pix>{% if destaque %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: (destaque.price * (100 - pix) / 100) | round } %}{% endif %}</span> no Pix</div><div class="n-l"><span data-pix-pct-label>{{ pix }}</span>% OFF no Pix</div></div>{% endif %}
        </div>
        <div class="n-installments n-tabular" data-hero-valor data-linha-parcela{% if vezes < 2 or (destaque and not destaque.display_price) %} hidden{% endif %}>ou <span data-vezes>{{ vezes }}</span>x de <span data-parcela>{% if destaque %}{% if vezes > 0 %}{% include 'snippets/nbg/dinheiro.tpl' with { valor: (destaque.price / vezes) | round } %}{% endif %}{% endif %}</span> sem juros no cartão</div>
        <div class="n-hero-sizes">
          <div class="n-lbl"><span>Tamanho</span><a href="{{ s.link_medidas ? s.link_medidas : store.contact_url ~ '#medidas' }}">Ver tabela de medidas</a></div>
          <div class="n-sizes" role="group" aria-label="Tamanhos" data-hero="tamanhos">{% if destaque %}{% include 'snippets/nbg/tamanhos.tpl' with { produto: destaque, classe: 'n-size' } %}{% endif %}</div>
        </div>
      </div>
      <div class="n-hero-cta"><a class="n-btn n-btn-buy n-pixel-step" href="{{ f.link ? f.link : store.products_url }}" {% if destaque %}data-nbg-add {% endif %}data-pede-tamanho data-hero="botao" role="button">{{ destaque ? 'Escolher tamanho →' : 'Ver a peça →' }}</a></div>
      <div class="n-hero-ship"><span>✓ 1ª troca grátis</span><span>✓ Envio rastreado</span>{% if frete %}<span>✓ Frete grátis acima de {{ frete }}</span>{% endif %}</div>
    </div>
    <div class="n-hero-visual" style="background:{{ f.cor }}" data-hero="visual">
      <div class="n-hero-golpe" aria-hidden="true" data-hero="golpe"></div>
      <div class="n-hero-giant n-display{{ f.nome | length > 7 ? ' n-small' : '' }}" style="color:{{ f.letra }}" aria-hidden="true" data-hero="gigante">{{ f.nome }}</div>
      <div class="n-hero-peca" data-hero="peca"><img class="n-hero-cutout{{ f.foto ? ' n-foto' : '' }}" src="{% if f.foto %}{{ f.produto.featured_image | product_image_url('1080p') }}{% else %}{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: f.block.settings.imagem, arquivo: f.block.settings.arquivo } %}{% endif %}" alt="Camiseta {{ f.nome }}, vista de costas" fetchpriority="high" width="800" height="800" data-hero="img"></div>
    </div>
  </section>
  <section class="n-roster" aria-label="{{ s.titulo }}">
    <div class="n-roster-head"><h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2><p class="n-so-desk">Clique no personagem para ver a peça em destaque</p><span class="n-so-cel">deslize →</span></div>
    <div class="n-roster-bar" role="tablist" aria-label="{{ s.titulo }}">
      {% for luta in lutas %}{% include 'blocks/nbg-lutador.tpl' with { luta: luta, ordem: loop.index0, secao: section.id } %}{% endfor %}
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Escolha seu personagem",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["home"] },
  "blocks": [{ "type": "nbg-lutador", "limit": 10 }],
  "settings": [
    { "type": "setting", "setting_type": "toggle", "id": "automatico", "label": "Mostrar os produtos da categoria escolhida, na ordem dela", "default": false },
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Produtos dos personagens" },
    { "type": "setting", "setting_type": "text", "id": "selo1", "label": "Selo amarelo", "default": "Drop 01" },
    { "type": "setting", "setting_type": "text", "id": "selo2", "label": "Selo ciano", "default": "Estampa A2" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "Camiseta oversized em algodão encorpado com estampa gigante A2 nas costas." },
    { "type": "setting", "setting_type": "url", "id": "link_medidas", "label": "Página da tabela de medidas (vazio usa a de contato)" },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título da barra", "default": "Escolha seu personagem" }
  ],
  "presets": [{ "name": "NBG · Escolha seu personagem", "blocks": [{ "type": "nbg-lutador" }] }]
}
{% endschema %}
