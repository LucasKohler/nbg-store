{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix' } %}{% endset %}{% set pix = pix | trim %}{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas' } %}{% endset %}{% set vezes = vezes | trim %}
<section class="n-trust n-so-desk" aria-label="Garantias">
  <div class="n-wrap">
    <div class="n-trust-item" data-rev><span class="n-ic" aria-hidden="true">A2</span><div>Estampa gigante A2<small>Algodão 100% encorpado</small></div></div>
    <div class="n-trust-item" data-rev>{% if pix > 0 %}<span class="n-ic" aria-hidden="true">{{ pix }}%</span><div>{{ pix }}% OFF no Pix<small>{{ vezes > 0 ? 'Ou ' ~ vezes ~ 'x sem juros no cartão' : 'Aprovação na hora' }}</small></div>{% elseif vezes > 0 %}<span class="n-ic" aria-hidden="true">{{ vezes }}x</span><div>{{ vezes }}x sem juros<small>Ou Pix, com aprovação na hora</small></div>{% else %}<span class="n-ic" aria-hidden="true">Pix</span><div>Pague com Pix<small>Aprovação na hora</small></div>{% endif %}</div>
    <div class="n-trust-item" data-rev><span class="n-ic" aria-hidden="true">RJ</span><div>Confecção própria<small>Nova Iguaçu · RJ desde 2015</small></div></div>
    <div class="n-trust-item" data-rev><span class="n-ic" aria-hidden="true">1ª</span><div>1ª troca grátis<small>Rastreio e suporte no WhatsApp</small></div></div>
  </div>
</section>
