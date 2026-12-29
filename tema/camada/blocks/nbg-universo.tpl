{# Fatia da seção nbg-universos. Com categoria, nome, séries e link vêm dela; o bloco só dá imagem e cor #}
{% set b = block ? block.settings : null %}
{% set propria = categoria and categoria.has_image and not b.imagem %}
<a class="n-uni{{ propria or b.foto ? ' n-uni-photo' : '' }}" href="{{ categoria ? categoria.url : (b.link ? b.link : store.products_url) }}" style="--c:{{ b ? b.cor : cor }};--fg:{{ b ? b.letra : '#FFFFFF' }}" data-rev="fatia"{% if block %} {{ block | block_attributes }}{% endif %}>{% if propria %}<img src="{{ categoria.images | first | category_image_url('large') }}" alt="" loading="lazy" decoding="async">{% elseif b %}<img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: b.imagem, arquivo: b.arquivo } %}" alt="" loading="lazy" decoding="async">{% endif %}<div class="n-cap"><h3 class="n-display">{{ categoria ? categoria.name | trim : b.titulo }}</h3><p>{{ categoria ? series : b.texto }}</p></div></a>
{% schema %}
{
  "name": "Universo",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título (sem o modo automático)", "default": "Jogos de luta e games" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Séries (sem o modo automático)", "default": "Mortal Kombat · KOF · Street Fighter" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Categoria" },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Imagem" },
    { "type": "setting", "setting_type": "text", "id": "arquivo", "label": "Imagem que vem com o tema", "default": "recorte-iori.webp" },
    { "type": "setting", "setting_type": "toggle", "id": "foto", "label": "É foto (preenche a fatia toda)", "default": false },
    { "type": "setting", "setting_type": "color", "id": "cor", "label": "Cor", "default": "#7A35D8" },
    { "type": "setting", "setting_type": "color", "id": "letra", "label": "Cor da letra", "default": "#FFFFFF" }
  ]
}
{% endschema %}
