{# Fatia da barra "Escolha seu personagem". A seção nbg-lutadores passa: luta, ordem, secao #}
{% set produto = luta.produto %}
{% set img %}{% if luta.foto %}{{ produto.featured_image | product_image_url('1080p') }}{% else %}{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: luta.block.settings.imagem, arquivo: luta.block.settings.arquivo } %}{% endif %}{% endset %}
<button type="button" class="n-fighter" role="tab" aria-selected="{{ ordem == 0 ? 'true' : 'false' }}" aria-controls="n-lutador-{{ secao }}" tabindex="{{ ordem == 0 ? '0' : '-1' }}" style="--c:{{ luta.cor }};--fg:{{ luta.letra }};--i:{{ ordem }}"{% if luta.block %} {{ luta.block | block_attributes }}{% endif %}
  data-lutador="{{ luta.nome }}" data-serie="{{ luta.serie }}{{ not produto or 'oversized' in produto.name | lower or 'ovesized' in produto.name | lower ? (luta.serie ? ' · ' : '') ~ 'Oversized' : '' }}" data-cor="{{ luta.cor }}" data-letra="{{ luta.letra }}" data-img="{{ img | trim }}"{% if luta.foto %} data-foto="1"{% endif %}
  data-link="{{ luta.link }}"{% if produto %} data-centavos="{{ produto.price }}" {% include 'snippets/nbg/compra-dados.tpl' with { produto: produto } %}{% endif %}>
  <img{% if luta.foto %} class="n-foto"{% endif %} src="{{ img | trim }}" alt="" loading="lazy" decoding="async">
  <span class="n-nm">{{ luta.nome }}<small>{{ luta.serie }}</small></span>
</button>
{% schema %}
{
  "name": "Personagem",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "nome", "label": "Nome", "default": "Scorpion" },
    { "type": "setting", "setting_type": "text", "id": "serie", "label": "Série ou jogo", "default": "Mortal Kombat" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Produto (o preço e os tamanhos vêm dele se também estiver na lista da seção)" },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Recorte da camiseta (fundo transparente)" },
    { "type": "setting", "setting_type": "text", "id": "arquivo", "label": "Recorte que vem com o tema", "default": "recorte-scorpion.webp" },
    { "type": "setting", "setting_type": "color", "id": "cor", "label": "Cor do personagem", "default": "#F5B800" },
    { "type": "setting", "setting_type": "color", "id": "letra", "label": "Cor da letra", "default": "#140A17" }
  ]
}
{% endschema %}
