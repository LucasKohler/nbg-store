{# Calculadora de frete da Nuvemshop (o store.js do Ipanema liga os botões). Parâmetros: id, variante #}
<div id="{{ id }}" data-shipping-url="{{ store.shipping_calculator_url | default('/frete/') }}" data-free-label="Grátis">
  <div class="n-frete" data-store="shipping-calculator">
    <div class="js-shipping-calculator-head with-form">
      <div class="js-shipping-calculator-with-zipcode n-frete-cep"><span>Entrega para o CEP <strong class="js-shipping-calculator-current-zip"></strong></span><a class="js-shipping-calculator-change-zipcode" href="#">Mudar</a></div>
      <div class="js-shipping-calculator-form">
        <div class="n-cep-row">
          <input type="tel" name="zipcode" class="js-shipping-input" placeholder="00000-000" maxlength="9" autocomplete="postal-code" aria-label="Seu CEP">
          <button type="button" class="js-calculate-shipping n-btn n-btn-dark n-btn-sm"><span class="js-calculate-shipping-wording">Calcular</span><span class="js-calculating-shipping-wording" style="display:none">Calculando</span><span class="loading" style="display:none"></span></button>
        </div>
        {% if variante %}<input type="hidden" name="variant_id" id="shipping-variant-id" value="{{ variante }}">{% endif %}
        <div class="n-erro js-ship-calculator-error invalid-zipcode" role="alert" style="display:none">Não encontramos este CEP. Confere os números?</div>
        <div class="n-erro js-ship-calculator-error js-ship-calculator-common-error" role="alert" style="display:none">Não deu para calcular agora. Tente de novo em alguns segundos.</div>
        <div class="n-erro js-ship-calculator-error js-ship-calculator-external-error" role="alert" style="display:none">A transportadora não respondeu. Tente de novo em alguns segundos.</div>
      </div>
    </div>
    <div class="js-shipping-calculator-spinner n-frete-espera" style="display:none"><i></i><i></i></div>
    <div class="js-shipping-calculator-response n-ship-res" style="display:none"></div>
  </div>
</div>
