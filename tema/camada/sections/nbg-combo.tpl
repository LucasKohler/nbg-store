{% set s = section.settings %}
{% set peca = (s.produtos.products is defined ? s.produtos.products : s.produtos) | first %}
{% if not peca %}{% for p in sections.primary.products %}{% if not peca and p.display_price and 'oversized' in p.name | lower %}{% set peca = p %}{% endif %}{% endfor %}{% endif %}
{% if not peca %}{% set peca = sections.primary.products | first %}{% endif %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo', peca: peca } %}{% endset %}{% set combo = combo | trim %}
{% set regra_texto %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-texto', peca: peca } %}{% endset %}{% set regra_texto = regra_texto | trim %}
{% set gratis %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-gratis', peca: peca } %}{% endset %}{% set gratis = gratis | trim %}
{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix', peca: peca } %}{% endset %}{% set pix = pix | trim %}
{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete', peca: null } %}{% endset %}{% set frete = frete | trim %}
{% set frete_valor %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor', peca: null } %}{% endset %}{% set frete_valor = frete_valor | trim %}
{% if combo and peca.display_price %}
{% set faixas = combo | split(',') | take(4) %}
{% set primeira = faixas[0] | split(':') %}
{% set minimo = primeira[0] * 1 %}{% set pct = primeira[1] * 1 %}
{% set preco = peca.price %}
{% set tipo = 'oversized' in peca.name | lower ? 'oversized' : 'peças' %}
<div class="nbg">
  <section class="n-sec n-combo" id="combo">
    <div class="n-wrap n-combo-grid">
      <div>
        <span class="n-kicker n-micro" data-rev>Combo</span>
        <h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2>
        <p class="n-lead" data-rev>{{ s.texto }}</p>
        <div class="n-combo-rule" data-rev>{{ regra_texto }}</div>
        {% if gratis %}<p class="n-lead" data-rev><b>{{ gratis }}.</b></p>{% endif %}
      </div>
      <div class="n-combo-panel" data-rev data-nbg-combo data-preco-peca="{{ preco }}" data-tipo="{{ tipo }}" data-faixas="{{ combo }}" data-pix-pct="{{ pix }}">
        <div class="n-steps" role="group" aria-label="Simule o seu combo" style="grid-template-columns:repeat({{ faixas | length + 1 }},1fr)">
          <button type="button" class="n-step n-on" data-pecas="1" aria-pressed="true"><b>1</b><span>peça</span></button>
          {% for faixa in faixas %}{% set f = faixa | split(':') %}<button type="button" class="n-step n-next" data-pecas="{{ f[0] }}" aria-pressed="false" aria-label="{{ f[0] }} peças, {{ f[1] }}% OFF"><b>{{ f[0] }}{{ loop.last ? '+' : '' }}</b><span>{{ f[1] }}% OFF</span></button>{% endfor %}
        </div>
        <div class="n-progress"><i data-combo="barra" style="width:{{ (100 / (faixas | length + 1)) | round }}%"></i></div>
        <div class="n-progress-lbl" aria-live="polite"><span data-combo="tem">Com 1 peça no combo</span><span data-combo="falta">{{ minimo == 2 ? 'Falta 1' : 'Faltam ' ~ (minimo - 1) }} para {{ pct }}% OFF</span></div>
        <div class="n-combo-total"><span class="n-combo-frase" data-combo="frase">1 {{ tipo == 'peças' ? 'peça' : tipo }}:</span><span class="n-t n-tabular" data-combo="total">{% include 'snippets/nbg/dinheiro.tpl' with { valor: preco } %}</span><span class="n-o n-tabular" data-combo="cheio" hidden>{% include 'snippets/nbg/dinheiro.tpl' with { valor: preco } %}</span></div>
        {% if pix > 0 %}<div class="n-combo-pix n-tabular">ou <span data-combo="pix">{% include 'snippets/nbg/dinheiro.tpl' with { valor: (preco * (100 - pix) / 100) | round } %}</span> no Pix</div>{% endif %}
        {% if frete > 0 %}<div class="n-ship-meter">
          <div class="n-rows"><span>Frete grátis a partir de {{ frete_valor }}</span></div>
          <div class="n-bar"><i data-combo="frete" style="width:{{ preco < frete ? (preco * 100 / frete) | round : 100 }}%"></i></div>
        </div>{% endif %}
        <a class="n-btn n-btn-buy n-pixel-step" href="{{ s.link ? s.link : store.products_url }}">Montar meu kit</a>
      </div>
    </div>
  </section>
</div>
{% endif %}
{% schema %}
{
  "name": "NBG · Combo",
  "class": "section-nbg",
  "settings": [
    { "type": "paragraph", "content": "Desconto, frete grátis e preço vêm do painel da Nuvemshop. Sem promoção por quantidade ativa, esta seção não aparece." },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Monte seu kit" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "Misture personagens e tamanhos à vontade. O desconto entra sozinho no carrinho." },
    { "type": "setting", "setting_type": "product_list", "id": "produtos", "label": "Peça do simulador (usa a primeira; vazio, a primeira oversized da loja)" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Link do botão" }
  ],
  "presets": [{ "name": "NBG · Combo" }]
}
{% endschema %}
