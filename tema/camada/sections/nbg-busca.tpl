{% set s = section.settings %}
<div class="nbg n-in n-p-busca">
  {% include 'snippets/nbg/migalhas.tpl' with { atual: 'Busca' ~ (query ? ': “' ~ query ~ '”' : '') } %}
  <section class="n-sbox">
    <div class="n-wrap">
      <span class="n-tag n-cyan n-micro" data-rev>Busca no catálogo</span>
      <h1 class="n-display n-busca-titulo" data-rev="titulo">{% if query %}<span class="n-so-desk">Resultados para </span>“{{ query }}”{% else %}O que você procura?{% endif %}</h1>
      <form class="n-sbar" action="{{ store.search_url }}" method="get" role="search"><input type="search" name="q" value="{{ query }}" placeholder="Busque personagem, anime ou game" aria-label="Buscar na loja"><button class="n-btn n-btn-buy n-pixel-step">Buscar</button></form>
      <div class="n-chips"><span class="n-micro n-so-desk">Populares:</span>{% for termo in s.populares | split(',') %}<a class="n-chip{{ termo | trim | lower == query | lower ? ' n-on' : '' }}" href="{{ store.search_url }}?q={{ termo | trim | url_encode }}">{{ termo | trim }}</a>{% endfor %}</div>
    </div>
  </section>
  <div class="n-res-wrap">
    <div class="n-wrap">
      {% if products %}
        <div class="n-res-head"><div role="status"><b>{{ products | length }}{{ pages.amount > 1 ? '+' : '' }}</b> {{ products | length == 1 ? 'peça encontrada' : 'peças encontradas' }}</div><div class="n-ordenar"><span class="n-tag n-micro n-so-desk">{{ settings.nbg_combo_pct | default(10) }}% OFF a partir de {{ settings.nbg_combo_min | default(2) }} peças</span>{% include 'snippets/nbg/ordenar.tpl' %}</div></div>
        <div class="n-pgrid js-product-table">{% for produto in products %}{% include 'snippets/nbg/card.tpl' with { produto: produto } %}{% endfor %}</div>
        {% include 'snippets/nbg/paginas.tpl' %}
      {% else %}
        <div class="n-vazio"><h2 class="n-display">Esse lutador ainda não chegou</h2><p>Confira a grafia ou procure pela série: “Mortal Kombat”, “Demon Slayer”, “X-Men”.</p><a class="n-btn n-btn-buy n-pixel-step" href="{{ store.products_url }}">Ver todas as peças</a></div>
      {% endif %}
    </div>
  </div>
  {% include 'snippets/nbg/garantias.tpl' %}
</div>
{% schema %}
{
  "name": "NBG · Busca",
  "class": "section-nbg",
  "enabled_on": { "page_templates": ["search"] },
  "settings": [{ "type": "setting", "setting_type": "text", "id": "populares", "label": "Buscas populares (separe por vírgula)", "default": "Mortal Kombat, X-Men, Yu Yu Hakusho, Demon Slayer, Gárgulas" }]
}
{% endschema %}
