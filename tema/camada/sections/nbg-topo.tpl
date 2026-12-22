{% set s = section.settings %}
{% set itens = menus[s.menu] %}
<div class="nbg n-topo{{ template == 'home' ? '' : ' n-in' }}" data-nbg-topo data-pix="{{ settings.nbg_pix | default(5) }}" data-parcelas="{{ settings.nbg_parcelas | default(3) }}" data-combo-min="{{ settings.nbg_combo_min | default(2) }}" data-combo-pct="{{ settings.nbg_combo_pct | default(10) }}" data-frete-perto="{{ settings.nbg_frete_perto | default(250) }}" data-frete-longe="{{ settings.nbg_frete_longe | default(350) }}" data-sacola-url="{{ store.cart_url }}">
  <a class="n-pular" href="#MainContent">Pular para o conteúdo</a>
  <div class="n-topbar" data-nbg-avisos>
    <span class="n-so-desk">Frete grátis <b>Sul/Sudeste</b> acima de R$ {{ settings.nbg_frete_perto | default(250) }}</span><i class="n-sep n-so-desk"></i>
    <span class="n-so-desk">Demais regiões acima de R$ {{ settings.nbg_frete_longe | default(350) }}</span><i class="n-sep n-so-desk"></i>
    <span class="n-so-desk"><b>{{ settings.nbg_pix | default(5) }}% OFF no Pix</b></span><i class="n-sep n-so-desk"></i>
    <span class="n-so-desk">{{ s.aviso }}</span>
    <div class="n-so-cel">Frete grátis <b>Sul/Sudeste</b> acima de R$ {{ settings.nbg_frete_perto | default(250) }} · <b>{{ settings.nbg_pix | default(5) }}% OFF no Pix</b></div>
    <div class="n-so-cel n-l2">Demais regiões acima de R$ {{ settings.nbg_frete_longe | default(350) }} · {{ s.aviso }}</div>
  </div>
  <div class="n-header">
    <div class="n-wrap">
      <button type="button" class="n-iconbtn n-so-cel" data-nbg-abre="n-menu" aria-label="Abrir o menu" aria-haspopup="dialog">{% include 'snippets/nbg/icone.tpl' with { nome: 'menu', traco: 2.4 } %}</button>
      <a href="{{ store.url }}" class="n-brand" aria-label="{{ store.name }} — início"><img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.logo, arquivo: 'logo.png' } %}" alt="{{ store.name }}"></a>
      <nav class="n-nav n-so-desk" aria-label="Navegação principal">
        {% for item in itens %}
          <span class="n-nav-item"><a href="{{ item.url }}"{% if item.current %} class="n-active" aria-current="page"{% endif %}{% if item.url | is_external %} target="_blank" rel="noopener"{% endif %}>{{ item.name }}</a>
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
          <details><summary class="n-display">{{ item.name }}</summary><div><a href="{{ item.url }}">Ver tudo</a>{% for sub in item.subitems %}<a href="{{ sub.url }}">{{ sub.name }}</a>{% endfor %}</div></details>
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
    { "type": "setting", "setting_type": "text", "id": "aviso", "label": "Último aviso da barra", "default": "3x sem juros · 1ª troca grátis" }
  ]
}
{% endschema %}
