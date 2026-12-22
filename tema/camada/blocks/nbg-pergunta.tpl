<details class="n-faq-item" open {{ block | block_attributes }}><summary class="n-faq-q"><span>{{ block.settings.pergunta }}</span><span class="n-mais" aria-hidden="true">+</span></summary><div class="n-faq-a">{{ block.settings.resposta }}</div></details>
{% schema %}
{
  "name": "Pergunta",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "pergunta", "label": "Pergunta", "default": "Como funciona a troca de tamanho?" },
    { "type": "setting", "setting_type": "text", "id": "resposta", "label": "Resposta", "default": "Chame no WhatsApp com o número do pedido em até 7 dias após receber. A primeira troca é por nossa conta." }
  ]
}
{% endschema %}
