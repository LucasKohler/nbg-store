{# Fatia da barra "Escolha seu lutador". A seção nbg-lutadores passa: block, produto, ordem #}
{% set b = block.settings %}
<button type="button" class="n-fighter" role="tab" aria-selected="{{ ordem == 0 ? 'true' : 'false' }}" aria-controls="n-lutador-{{ secao }}" tabindex="{{ ordem == 0 ? '0' : '-1' }}" style="--c:{{ b.cor }};--fg:{{ b.letra }};--i:{{ ordem }}" {{ block | block_attributes }}
  data-lutador="{{ b.nome }}" data-serie="{{ b.serie }}" data-cor="{{ b.cor }}" data-letra="{{ b.letra }}" data-img="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: b.imagem, arquivo: b.arquivo } %}"
  data-link="{{ produto ? produto.url : (b.link ? b.link : store.products_url) }}"{% if produto %} data-centavos="{{ produto.price }}" {% include 'snippets/nbg/compra-dados.tpl' with { produto: produto } %}{% endif %}>
  <img src="{% include 'snippets/nbg/url-imagem.tpl' with { escolhida: b.imagem, arquivo: b.arquivo } %}" alt="" loading="lazy" decoding="async">
  <span class="n-nm">{{ b.nome }}<small>{{ b.serie }}</small></span>
</button>
{% schema %}
{
  "name": "Lutador",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "nome", "label": "Nome", "default": "Scorpion" },
    { "type": "setting", "setting_type": "text", "id": "serie", "label": "Série ou jogo", "default": "Mortal Kombat" },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Produto (o preço e os tamanhos vêm dele se também estiver na lista da seção)" },
    { "type": "setting", "setting_type": "image_picker", "id": "imagem", "label": "Recorte da camiseta (fundo transparente)" },
    { "type": "setting", "setting_type": "text", "id": "arquivo", "label": "Recorte que vem com o tema", "default": "recorte-scorpion.webp" },
    { "type": "setting", "setting_type": "color", "id": "cor", "label": "Cor do lutador", "default": "#F5B800" },
    { "type": "setting", "setting_type": "color", "id": "letra", "label": "Cor da letra", "default": "#140A17" }
  ]
}
{% endschema %}
