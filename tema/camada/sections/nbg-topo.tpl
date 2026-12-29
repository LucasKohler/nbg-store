{% set s = section.settings %}
{% set itens = menus[s.menu] %}
{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix' } %}{% endset %}{% set pix = pix | trim %}
{% set vezes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'parcelas' } %}{% endset %}{% set vezes = vezes | trim %}
{% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete' } %}{% endset %}{% set frete = frete | trim %}
{% set frete_valor %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor' } %}{% endset %}{% set frete_valor = frete_valor | trim %}
{% set frete_curto %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-curto' } %}{% endset %}{% set frete_curto = frete_curto | trim %}
{% set regioes %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-regioes' } %}{% endset %}{% set regioes = regioes | trim %}
{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo' } %}{% endset %}{% set combo = combo | trim %}
{% set combo_texto %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-texto' } %}{% endset %}{% set combo_texto = combo_texto | trim %}
<div class="nbg n-topo{{ template == 'home' ? '' : ' n-in' }}" data-nbg-topo data-pix="{{ pix }}" data-parcelas="{{ vezes }}" data-combo="{{ combo }}" data-frete="{{ frete }}" data-frete-regioes="{{ regioes }}" data-sacola-url="{{ store.cart_url }}" data-janela="{{ settings.nbg_janela_cupom ? '1' : '0' }}" data-lembrete="{{ settings.nbg_lembrete_sacola ? '1' : '0' }}" data-servico="{{ settings.nbg_servico_whatsapp | default('https://nbg-whatsapp.lucaskohler.workers.dev') | escape }}" data-zap="{{ store.whatsapp | default('') | escape }}"{% if template == 'cart' and settings.nbg_lembrete_sacola and customer and customer.email and customer.phone %} data-cliente-email="{{ customer.email | escape }}" data-cliente-telefone="{{ customer.phone | escape }}"{% endif %}>
  <a class="n-pular" href="#MainContent">Pular para o conteúdo</a>
  <div class="n-topbar" data-nbg-avisos>
    {% if frete_valor %}<span class="n-so-desk">Frete grátis acima de <b>{{ frete_valor }}</b></span><i class="n-sep n-so-desk"></i>{% endif %}
    {% if combo_texto %}<span class="n-so-desk"><b>{{ combo_texto }}</b></span><i class="n-sep n-so-desk"></i>{% endif %}
    {% if pix > 0 %}<span class="n-so-desk"><b>{{ pix }}% OFF no Pix</b></span><i class="n-sep n-so-desk"></i>{% endif %}
    {% if settings.nbg_cashback %}<span class="n-so-desk"><b>{{ settings.nbg_cashback }}</b></span><i class="n-sep n-so-desk"></i>{% endif %}
    <span class="n-so-desk">{% if vezes > 0 %}{{ vezes }}x sem juros · {% endif %}{{ s.aviso }}</span>
    {% if frete_valor or pix > 0 %}<div class="n-so-cel">{% if frete_valor %}Frete grátis acima de <b>{{ frete_curto }}</b>{% endif %}{% if pix > 0 %}{{ frete_valor ? ' · ' : '' }}<b>{{ pix }}% OFF no Pix</b>{% endif %}</div>{% endif %}
    <div class="n-so-cel n-l2">{{ combo_texto ? combo_texto : s.aviso }}</div>
  </div>
  <div class="n-header">
    <div class="n-wrap">
      <button type="button" class="n-iconbtn n-so-cel" data-nbg-abre="n-menu" aria-label="Abrir o menu" aria-haspopup="dialog">{% include 'snippets/nbg/icone.tpl' with { nome: 'menu', traco: 2.4 } %}</button>
      <a href="{{ store.url }}" class="n-brand" aria-label="{{ store.name }} — início"><img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.logo, arquivo: 'logo.png' } %}" alt="{{ store.name }}"></a>
      <nav class="n-nav n-so-desk" aria-label="Navegação principal">
        {% for item in itens %}
          <span class="n-nav-item"><a{% if item.url %} href="{{ item.url }}"{% else %} tabindex="0"{% endif %}{% if item.current %} class="n-active" aria-current="page"{% endif %}{% if item.url | is_external %} target="_blank" rel="noopener"{% endif %}>{{ item.name }}</a>
            {% if item.subitems %}<div class="n-sub">{% for sub in item.subitems %}<a href="{{ sub.url }}">{{ sub.name }}</a>{% endfor %}</div>{% endif %}
          </span>
        {% endfor %}
      </nav>
      <form class="n-search" action="{{ store.search_url }}" method="get" role="search">
        <button type="submit" aria-label="Buscar">{% include 'snippets/nbg/icone.tpl' with { nome: 'busca', tamanho: 20, traco: 2.4 } %}</button>
        <input type="search" name="q" value="{{ template == 'search' ? query : '' }}" placeholder="Busque personagem ou série" aria-label="Buscar na loja" autocomplete="off">
      </form>
      <div class="n-actions">
        <a class="n-iconbtn" href="{{ customer ? store.customer_home_url : store.customer_login_url }}" aria-label="Minha conta">{% include 'snippets/nbg/icone.tpl' with { nome: 'conta', traco: 2.2 } %}</a>
        <a class="n-iconbtn" href="{{ store.cart_url }}" data-nbg-sacola aria-label="Sacola">{% include 'snippets/nbg/icone.tpl' with { nome: 'sacola', traco: 2.2 } %}<span class="n-cart-count n-tabular js-cart-widget-amount" data-nbg-contador>{{ cart.items_count | default(0) }}</span></a>
      </div>
    </div>
  </div>
  <dialog class="n-gaveta" id="n-menu" aria-label="Menu">
    <div class="n-gaveta-topo"><span class="n-micro">Escolha seu lado</span><button type="button" class="n-iconbtn" data-nbg-fecha aria-label="Fechar o menu">{% include 'snippets/nbg/icone.tpl' with { nome: 'fechar', traco: 2.4 } %}</button></div>
    <nav aria-label="Menu do celular">
      {% for item in itens %}
        {% if item.subitems %}
          <details><summary class="n-display">{{ item.name }}</summary><div>{% if item.url %}<a href="{{ item.url }}">Ver tudo</a>{% endif %}{% for sub in item.subitems %}<a href="{{ sub.url }}">{{ sub.name }}</a>{% endfor %}</div></details>
        {% else %}
          <a class="n-display" href="{{ item.url }}">{{ item.name }}</a>
        {% endif %}
      {% endfor %}
    </nav>
    <div class="n-gaveta-pe"><a href="{{ customer ? store.customer_home_url : store.customer_login_url }}">Minha conta</a><a href="{{ store.contact_url }}">Ajuda e contato</a>{% if store.whatsapp %}<a href="{{ store.whatsapp }}" target="_blank" rel="noopener">WhatsApp</a>{% endif %}</div>
  </dialog>
</div>
{% schema %}
{
  "name": "NBG · Topo",
  "class": "section-nbg-topo",
  "enabled_on": { "layout_templates": ["header"] },
  "settings": [
    { "type": "setting", "setting_type": "image_picker", "id": "logo", "label": "Logo (vazio usa a do tema)" },
    { "type": "setting", "setting_type": "menu", "id": "menu", "label": "Menu", "default": "navigation" },
    { "type": "setting", "setting_type": "text", "id": "aviso", "label": "Último aviso da barra", "default": "1ª troca grátis" }
  ]
}
{% endschema %}
