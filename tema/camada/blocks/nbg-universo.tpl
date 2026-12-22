{# Fatia da seção nbg-universos #}
{% set b = block.settings %}
<a class="n-uni{{ b.foto ? ' n-uni-photo' : '' }}" href="{{ b.link ? b.link : store.products_url }}" style="--c:{{ b.cor }};--fg:{{ b.letra }}" data-rev="fatia" {{ block | block_attributes }}><img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: b.imagem, arquivo: b.arquivo } %}" alt="" loading="lazy" decoding="async"><div class="n-cap"><h3 class="n-display">{{ b.titulo }}</h3><p>{{ b.texto }}</p></div></a>
{% schema %}
{
  "name": "Universo",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Jogos de luta e games" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Séries", "default": "Mortal Kombat · KOF · Street Fighter" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Categoria" },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Imagem" },
    { "type": "setting", "setting_type": "text", "id": "arquivo", "label": "Imagem que vem com o tema", "default": "recorte-iori.webp" },
    { "type": "setting", "setting_type": "toggle", "id": "foto", "label": "É foto (preenche a fatia toda)", "default": false },
    { "type": "setting", "setting_type": "color", "id": "cor", "label": "Cor", "default": "#7A35D8" },
    { "type": "setting", "setting_type": "color", "id": "letra", "label": "Cor da letra", "default": "#FFFFFF" }
  ]
}
{% endschema %}
