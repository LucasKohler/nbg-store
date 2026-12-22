{# Página "Sobre e ajuda" do v5. Em contato mostra tudo; nas páginas criadas no painel mostra o texto da página
   e, se o endereço dela estiver em "páginas completas", o bloco inteiro. #}
{% set s = section.settings %}
{% set grade %}{% include 'snippets/nbg/grade.tpl' %}{% endset %}{% set grade = grade | trim %}
{# A tabela vem da primeira oversized da loja que tenha as medidas na descrição #}
{% set medidas = '' %}{% for p in sections.primary.products %}{% if not medidas and 'oversized' in p.name | lower %}{% set medidas %}{% include 'snippets/nbg/medidas-da-peca.tpl' with { peca: p } %}{% endset %}{% set medidas = medidas | trim %}{% endif %}{% endfor %}{% if not medidas %}{% set medidas = s.medidas %}{% endif %}
{% set completa = template == 'contact' %}
{% if template == 'page' %}{% for parte in s.completas | split(',') %}{% if parte | trim and (parte | trim) in page.url %}{% set completa = true %}{% endif %}{% endfor %}{% endif %}
{% set nome = template == 'page' ? page.name : 'Nossa história & ajuda' %}
{% set base = template == 'contact' ? '' : store.contact_url %}
<div class="nbg n-in n-p-sobre-ajuda">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: nome } %}
  <section class="n-page-banner">
    <div class="n-wrap">
      <div><span class="n-tag n-micro" data-rev>{{ s.selo }}</span><h1 class="n-display" data-rev="titulo">{{ nome }}</h1>{% if completa %}<p data-rev>{{ s.texto }}</p>{% endif %}</div>
      {% if store.whatsapp %}<a href="{{ store.whatsapp }}" target="_blank" rel="noopener" class="n-btn n-btn-buy n-pixel-step">Falar no WhatsApp</a>{% endif %}
    </div>
  </section>
  <nav class="n-tabs" aria-label="Assuntos de ajuda" data-nbg-abas><div class="n-wrap">
    <a class="n-tab" href="{{ completa ? '' : base }}#historia">Nossa história</a><a class="n-tab" href="{{ completa ? '' : base }}#medidas">Tabela de medidas</a><a class="n-tab" href="{{ completa ? '' : base }}#envios">Envio e trocas</a><a class="n-tab" href="{{ completa ? '' : base }}#contato">FAQ e contato</a>
  </div></nav>
  <div class="n-sec">
    <div class="n-wrap">
      {% if template == 'page' and page.content %}<article class="n-box n-texto n-pagina-texto">{{ page.content | raw }}</article>{% endif %}
      {% if completa %}
      <div class="n-story-grid" id="historia">
        <div>
          <span class="n-tag n-cyan n-micro" data-rev>Nascidos na comunidade</span>
          <h2 class="n-display n-hist-titulo" data-rev="titulo">{{ s.historia_titulo }}</h2>
          <p class="n-hist-texto" data-rev>{{ s.historia }}</p>
          <div class="n-stat-row">
            <div class="n-stat" data-rev><b data-conta="2015">2015</b><span>No ar desde</span></div><div class="n-stat" data-rev><b>A2</b><span>Estampa gigante</span></div>{% if grade %}<div class="n-stat" data-rev><b>{{ grade | split(' ao ') | join('–') }}</b><span>Grade completa</span></div>{% endif %}
          </div>
        </div>
        <div class="n-hist-foto" data-rev="moldura"><img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: s.imagem, arquivo: 'foto-kit.webp' } %}" alt="Peças da NBG" loading="lazy" width="800" height="550"></div>
      </div>
      <div class="n-two-col">
        <div class="n-box" id="medidas" data-rev><span class="n-tag n-cyan n-micro">Guia de medidas</span><h2 class="n-display">Oversized</h2><p class="n-nota">Modelagem ampla com ombro deslocado e gola grossa 3cm.</p>{% include 'snippets/nbg/medidas.tpl' with { linhas: medidas } %}</div>
        <div class="n-box" id="envios" data-rev><span class="n-tag n-micro">Envio, frete e trocas</span><h2 class="n-display">Regras transparentes</h2>
          <ul class="n-regras">
            {% set frete %}{% include 'snippets/nbg/regra.tpl' with { regra: 'frete-valor' } %}{% endset %}{% set frete = frete | trim %}{% set pix %}{% include 'snippets/nbg/regra.tpl' with { regra: 'pix' } %}{% endset %}{% set pix = pix | trim %}{% set combo %}{% include 'snippets/nbg/regra.tpl' with { regra: 'combo-faixas' } %}{% endset %}{% set combo = combo | trim %}
            {% if frete %}<li><b>🚚 Frete grátis:</b> em compras acima de <b>{{ frete }}</b> (envio econômico).</li>{% endif %}
            {% if combo %}<li><b>⚡ Combo:</b> {{ combo }}. O desconto entra sozinho na sacola.</li>{% endif %}
            {% if pix > 0 %}<li><b>⚡ {{ pix }}% OFF no Pix:</b> desconto aplicado no checkout.</li>{% endif %}
            {% if settings.nbg_cashback %}<li><b>💰 Cashback:</b> {{ settings.nbg_cashback }}</li>{% endif %}
            <li><b>🔄 1ª troca grátis:</b> {{ s.troca }}</li>
            <li><b>📦 Rastreio:</b> {{ s.rastreio }}</li>
          </ul>
        </div>
      </div>
      <div class="n-two-col" id="contato">
        <div class="n-box" data-rev><span class="n-tag n-micro">Perguntas frequentes</span><h2 class="n-display">FAQ rápido</h2>{% for block in section.blocks %}{% include 'blocks/' ~ block.type ~ '.tpl' with { block: block } %}{% endfor %}</div>
        <div class="n-box" data-rev><span class="n-tag n-cyan n-micro">Fale com a NBG</span><h2 class="n-display">Envie uma mensagem</h2>
          {% if contact and contact.success %}<p class="n-certo" role="status">Mensagem enviada! Logo a gente responde.</p>{% elseif contact and contact.type %}<p class="n-erro" role="alert">Não deu para enviar. Confira o e-mail e a mensagem.</p>{% endif %}
          <form id="contact-form" class="n-cform js-winnie-pooh-form" action="/winnie-pooh" method="post" data-store="contact-form">
            <div class="n-escondido winnie-pooh" aria-hidden="true"><label for="winnie-pooh">Não preencher este campo:</label><input type="text" id="winnie-pooh" name="winnie-pooh" tabindex="-1" autocomplete="off"></div>
            <input type="hidden" name="product" value="{{ product.id }}"><input type="hidden" name="type" value="contact">
            <input type="text" name="name" placeholder="Seu nome" aria-label="Seu nome" autocomplete="name" required>
            <input type="email" name="email" placeholder="Seu e-mail" aria-label="Seu e-mail" autocomplete="email" required>
            <input type="tel" name="phone" placeholder="WhatsApp (opcional)" aria-label="WhatsApp (opcional)" autocomplete="tel">
            <textarea name="message" rows="3" placeholder="Como podemos ajudar? Se for sobre um pedido, conte o número." aria-label="Mensagem" required></textarea>
            <button type="submit" name="contact" value="1" class="n-btn n-btn-buy n-pixel-step">Enviar mensagem</button>
          </form>
        </div>
      </div>
      {% endif %}
    </div>
  </div>
  {% include 'snippets/nbg/garantias.tpl' %}
</div>
{% schema %}
{
  "name": "NBG · Sobre e ajuda",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["page", "contact"] },
  "blocks": [{ "type": "nbg-pergunta", "limit": 12 }],
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "completas", "label": "Páginas completas (parte do endereço, separe por vírgula)", "default": "sobre, quem-somos" },
    { "type": "setting", "setting_type": "text", "id": "selo", "label": "Selo", "default": "Nova Iguaçu · RJ · desde 2015" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto do topo", "default": "Tudo sobre a confecção própria da NBG Store, tabela de medidas, frete, trocas e contato direto." },
    { "type": "setting", "setting_type": "text", "id": "historia_titulo", "label": "História: título", "default": "Streetwear geek de verdade" },
    { "type": "setting", "setting_type": "text", "id": "historia", "label": "História: texto", "default": "A Noobs Games Store (NBG) nasceu em 2015 no Rio de Janeiro com uma missão simples: tirar a camiseta geek do molde básico e trazer modelagem oversized encorpada com estampa gigante A2 de animes clássicos, games de luta e cultura pop." },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Foto da história" },
    { "type": "setting", "setting_type": "text", "id": "medidas", "label": "Medidas em cm (tamanho largura comprimento manga; ...)", "default": "P 55 74 24; M 58 77 25; G 61 80 26; GG 64 83 27; G1 68 86 28" },
    { "type": "setting", "setting_type": "text", "id": "troca", "label": "Regra da troca", "default": "até 7 dias corridos após o recebimento para troca de tamanho ou devolução (CDC)." },
    { "type": "setting", "setting_type": "text", "id": "rastreio", "label": "Regra do rastreio", "default": "código enviado por e-mail e WhatsApp assim que o pedido é postado." }
  ]
}
{% endschema %}
