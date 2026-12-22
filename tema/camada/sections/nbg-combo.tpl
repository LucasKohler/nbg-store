{% set s = section.settings %}
{% set minimo = settings.nbg_combo_min | default(2) %}
{% set pct = settings.nbg_combo_pct | default(10) %}
{% set pix = settings.nbg_pix | default(5) %}
{% set preco = s.preco * 100 %}
{% set cheio = preco * minimo %}
{% set total = (cheio * (100 - pct) / 100) | round %}
<div class="nbg">
  <section class="n-sec n-combo" id="combo">
    <div class="n-wrap n-combo-grid">
      <div>
        <span class="n-kicker n-micro" data-rev>Combo</span>
        <h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2>
        <p class="n-lead" data-rev>{{ s.texto }}</p>
        <div class="n-combo-rule" data-rev>{{ pct }}% OFF a partir de {{ minimo }} peças</div>
      </div>
      <div class="n-combo-panel" data-rev data-nbg-combo data-preco-peca="{{ preco }}">
        <div class="n-steps" role="group" aria-label="Simule o seu combo">
          <button type="button" class="n-step n-on" data-pecas="1" aria-pressed="true"><b>1</b><span>peça</span></button>
          <button type="button" class="n-step n-next" data-pecas="2" aria-pressed="false"><b>2</b><span>peças{{ minimo <= 2 ? ' · ' ~ pct ~ '% OFF' : '' }}</span></button>
          <button type="button" class="n-step n-next" data-pecas="3" aria-pressed="false"><b>3+</b><span>peças{{ minimo <= 3 ? ' · ' ~ pct ~ '% OFF' : '' }}</span></button>
        </div>
        <div class="n-progress"><i data-combo="barra"></i></div>
        <div class="n-progress-lbl" aria-live="polite"><span data-combo="tem">Com 1 peça no combo</span><span data-combo="falta">Falta {{ minimo - 1 }} para {{ pct }}% OFF</span></div>
        <div class="n-combo-total"><span class="n-combo-frase" data-combo="frase">{{ minimo }} oversized com {{ pct }}% OFF:</span><span class="n-t n-tabular" data-combo="total">{% include 'snippets/nbg/dinheiro.tpl' with { valor: total } %}</span><span class="n-o n-tabular" data-combo="cheio">{% include 'snippets/nbg/dinheiro.tpl' with { valor: cheio } %}</span></div>
        <div class="n-combo-pix n-tabular">ou <span data-combo="pix">{% include 'snippets/nbg/dinheiro.tpl' with { valor: (total * (100 - pix) / 100) | round } %}</span> no Pix</div>
        <div class="n-ship-meter">
          <div class="n-rows"><span>Frete grátis Sul/Sudeste a partir de R$ {{ settings.nbg_frete_perto | default(250) }}</span><span>Demais regiões a partir de R$ {{ settings.nbg_frete_longe | default(350) }}</span></div>
          <div class="n-bar"><i data-combo="frete" style="width:50%"></i></div>
        </div>
        <a class="n-btn n-btn-buy n-pixel-step" href="{{ s.link ? s.link : store.products_url }}">Montar combo</a>
      </div>
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Combo",
  "class": "section-nbg",
  "settings": [
    { "type": "paragraph", "content": "O desconto e o frete grátis de verdade são os do painel da Nuvemshop. Aqui é só a explicação; os números ficam em Configurações do tema > NBG." },
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Monte seu combo" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "Misture personagens e tamanhos à vontade. O desconto entra sozinho no carrinho." },
    { "type": "setting", "setting_type": "number", "id": "preco", "label": "Preço de uma oversized (R$)", "default": 125 },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Link do botão" }
  ],
  "presets": [{ "name": "NBG · Combo" }]
}
{% endschema %}
