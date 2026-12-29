{# Entrar e criar conta. No cadastro, o formulário é o próprio main-register do Ipanema (tem o reCAPTCHA da loja), logo abaixo. #}
{% set s = section.settings %}
{% set entrar = template == 'account/login' %}
<div class="nbg n-in n-p-minha-conta{{ entrar ? '' : ' n-conta-topo' }}">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: 'Minha conta' } %}
  <section class="n-page-banner"><div class="n-wrap"><div><span class="n-tag n-cyan n-micro" data-rev>Área do cliente · NBG Store</span><h1 class="n-display" data-rev="titulo">{{ entrar ? 'Minha conta & rastreio' : 'Criar conta' }}</h1><p data-rev>{{ s.texto }}</p>{% if not entrar %}<p class="n-nota" data-rev>Ao informar seu telefone, você concorda em receber mensagens da {{ store.name }} pelo WhatsApp sobre seu pedido e ofertas.</p>{% endif %}</div></div></section>
  <div class="n-acc">
    <div class="n-wrap n-acc-grid">
      <div class="n-panel" data-rev>
        <nav class="n-atabs" aria-label="Entrar ou criar conta"><a class="n-atab{{ entrar ? ' n-on' : '' }}" href="{{ store.customer_login_url }}"{{ entrar ? ' aria-current="page"' | raw : '' }}>Entrar</a><a class="n-atab{{ entrar ? '' : ' n-on' }}" href="{{ store.customer_register_url }}"{{ entrar ? '' : ' aria-current="page"' | raw }}>Criar conta</a></nav>
        {% if entrar %}
        <div class="js-too-many-attempts n-erro" role="alert" style="display:none">Muitas tentativas. Tente de novo em <span class="js-too-many-attempts-countdown"></span></div>
        {% if result and result.invalid %}<p class="n-erro" role="alert">E-mail ou senha não conferem.</p>{% endif %}
        <form id="login-form" action="" method="post" class="js-form" data-store="account-login">
          <div class="n-fld"><label for="n-email">E-mail</label><input id="n-email" type="email" name="email" value="{{ result.email }}" class="js-account-input" placeholder="voce@email.com" autocomplete="email" required></div>
          <div class="n-fld"><label for="n-senha">Senha</label><input id="n-senha" type="password" name="password" class="js-account-input js-password-input" placeholder="••••••••" autocomplete="current-password" required></div>
          <div class="n-esqueci"><a href="{{ store.customer_reset_password_url }}">Esqueci minha senha</a></div>
          <button type="submit" class="n-btn n-btn-buy n-pixel-step">Entrar na conta</button>
        </form>
        {% endif %}
      </div>
      {% if entrar %}
      <div class="n-panel" data-rev>
        <span class="n-tag n-micro">Acompanhe sua entrega</span>
        <h2 class="n-display n-rastreio-titulo">Rastrear pedido</h2>
        <p class="n-nota">Entre na conta para ver cada pedido e o código de rastreio, ou chame a gente com o número do pedido.</p>
        {% if store.whatsapp %}<a class="n-btn n-btn-dark n-btn-sm n-rastreio-zap" href="{{ store.whatsapp }}" target="_blank" rel="noopener">Perguntar no WhatsApp</a>{% endif %}
        <div class="n-track-card" data-nbg-etapas><div class="n-micro">Caminho do seu pedido</div><div class="n-tsteps"><div class="n-tstep">1. Pago</div><div class="n-tstep">2. Produção</div><div class="n-tstep">3. Em rota</div><div class="n-tstep">4. Entregue</div></div></div>
      </div>
      {% endif %}
    </div>
  </div>
  {% if entrar %}{% include 'snippets/nbg/garantias.tpl' %}{% endif %}
</div>
{% schema %}
{
  "name": "NBG · Minha conta",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["account/login", "account/register"] },
  "settings": [{ "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto do topo", "default": "Acesse seus pedidos, endereços salvos e acompanhe o código de rastreio." }]
}
{% endschema %}
