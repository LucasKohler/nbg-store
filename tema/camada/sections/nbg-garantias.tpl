<div class="nbg">
  <section class="n-trust" aria-label="Garantias">
    <div class="n-wrap">
      <div class="n-trust-item" data-rev="traco"><div class="n-ic">{% include 'snippets/nbg/icone.tpl' with { nome: 'troca', tamanho: 22 } %}</div><div>1ª troca grátis<small>Troque o tamanho sem custo</small></div></div>
      <div class="n-trust-item" data-rev="traco"><div class="n-ic">{% include 'snippets/nbg/icone.tpl' with { nome: 'cartao', tamanho: 22 } %}</div><div>{{ settings.nbg_parcelas | default(3) }}x sem juros<small>No cartão de crédito</small></div></div>
      <div class="n-trust-item" data-rev="traco"><div class="n-ic">{% include 'snippets/nbg/icone.tpl' with { nome: 'pix', tamanho: 22 } %}</div><div>{{ settings.nbg_pix | default(5) }}% OFF no Pix<small>Aprovação na hora</small></div></div>
      <div class="n-trust-item" data-rev="traco"><div class="n-ic">{% include 'snippets/nbg/icone.tpl' with { nome: 'conversa', tamanho: 22 } %}</div><div>Rastreio no WhatsApp<small>Acompanhe seu pedido</small></div></div>
    </div>
  </section>
</div>
{% schema %}
{ "name": "NBG · Garantias", "class": "section-nbg", "settings": [], "presets": [{ "name": "NBG · Garantias" }] }
{% endschema %}
