{% set s = section.settings %}
<div class="nbg{{ template == 'home' ? '' : ' n-in' }}">
  <div class="n-footer">
    <div class="n-wrap">
      <div class="n-foot-grid">
        <div class="n-foot-brand">
          <img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.logo, arquivo: 'logo.png' } %}" alt="{{ store.name }}" loading="lazy">
          <p>{{ s.texto }}</p>
          <div class="n-social">{% if store.instagram %}<a href="{{ store.instagram }}" target="_blank" rel="noopener">Instagram</a>{% endif %}{% if store.whatsapp %}<a href="{{ store.whatsapp }}" target="_blank" rel="noopener">WhatsApp</a>{% endif %}</div>
        </div>
        <div><h4>Comprar</h4><ul>{% for item in menus[s.menu_comprar] %}{% if item.url %}<li><a href="{{ item.url }}">{{ item.name }}</a></li>{% endif %}{% endfor %}</ul></div>
        <div><h4>Ajuda</h4><ul>{% for item in menus[s.menu_ajuda] %}{% if item.url %}<li><a href="{{ item.url }}">{{ item.name }}</a></li>{% endif %}{% endfor %}<li><a href="{{ store.contact_url }}">Fale com a gente</a></li></ul></div>
        <div class="n-foot-nbg"><div>
          <h4>NBG</h4><ul><li><a href="{{ s.link_historia ? s.link_historia : store.contact_url }}">Nossa história</a></li><li>{{ s.cidade }}</li></ul></div><div>
          <h4 class="n-foot-pag">Pagamento</h4>
          <div class="n-pay">{% set nomes = { 'payment-method-types_pix': 'Pix', visa: 'Visa', mastercard: 'Master', amex: 'Amex', diners: 'Diners', br_elo: 'Elo', br_hipercard: 'Hiper', br_aura: 'Aura', br_discover: 'Discover', boleto: 'Boleto' } %}{% for forma in settings.payments %}{% if nomes[forma] is defined %}<span{% if 'pix' in forma %} class="n-pix"{% endif %}>{{ nomes[forma] }}</span>{% endif %}{% endfor %}</div>
        </div></div>
      </div>
      <div class="n-foot-bottom"><span>{{ store.business_name | default(store.name) }}{% if store.business_id %} · CNPJ {{ store.business_id }}{% endif %} · {{ store.domain }}</span><span>{{ s.assinatura }}</span></div>
      <div class="n-foot-legal"><a href="https://www.nuvemshop.com.br" target="_blank" rel="nofollow noopener">Criado com Nuvemshop</a></div>
    </div>
  </div>
</div>
{% schema %}
{
  "name": "NBG · Rodapé",
  "class": "section-nbg-rodape",
  "enabled_on": { "layout_templates": ["footer"] },
  "settings": [
    { "type": "setting", "setting_type": "image_picker", "id": "logo", "label": "Logo (vazio usa a do tema)" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto da marca", "default": "Streetwear oversized com estampa A2 de animes, games e cultura pop. Confecção própria no Rio de Janeiro." },
    { "type": "setting", "setting_type": "menu", "id": "menu_comprar", "label": "Menu Comprar", "default": "navigation" },
    { "type": "setting", "setting_type": "menu", "id": "menu_ajuda", "label": "Menu Ajuda", "default": "footer" },
    { "type": "setting", "setting_type": "url", "id": "link_historia", "label": "Página da história" },
    { "type": "setting", "setting_type": "text", "id": "cidade", "label": "Cidade", "default": "Nova Iguaçu · RJ" },
    { "type": "setting", "setting_type": "text", "id": "assinatura", "label": "Assinatura", "default": "Sua loja noob <3" }
  ]
}
{% endschema %}
