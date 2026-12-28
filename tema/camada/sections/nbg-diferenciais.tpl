{% set s = section.settings %}
{% set grade %}{% include 'snippets/nbg/grade.tpl' %}{% endset %}{% set grade = grade | trim %}
<div class="nbg">
  <section class="n-craft" aria-label="Diferenciais">
    <div class="n-wrap">
      {% for i in 1..4 %}
        {% set icones = ['algodao', 'estampa', 'camiseta', 'local'] %}
        <div class="n-craft-item" data-rev="traco" style="--i:{{ i }}"><div class="n-ic">{% include 'snippets/nbg/icone.tpl' with { nome: icones[i - 1] } %}</div><div><b>{{ attribute(s, 'titulo' ~ i) }}</b><span>{{ attribute(s, 'texto' ~ i) | split(', do {tamanhos}') | join(grade ? ', do ' ~ grade : '') }}</span></div></div>
      {% endfor %}
    </div>
  </section>
</div>
{% schema %}
{
  "name": "NBG · Diferenciais",
  "class": "section-nbg",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo1", "label": "Título 1", "default": "Algodão 100% encorpado" },
    { "type": "setting", "setting_type": "text", "id": "texto1", "label": "Texto 1", "default": "Alta gramatura, toque firme e feito para durar." },
    { "type": "setting", "setting_type": "text", "id": "titulo2", "label": "Título 2", "default": "Estampa gigante A2" },
    { "type": "setting", "setting_type": "text", "id": "texto2", "label": "Texto 2", "default": "Arte monumental nas costas, em alta definição." },
    { "type": "setting", "setting_type": "text", "id": "titulo3", "label": "Título 3", "default": "Modelagem Oversized real" },
    { "type": "setting", "setting_type": "text", "id": "texto3", "label": "Texto 3 ({tamanhos} vira a grade da loja)", "default": "Corte amplo de streetwear, do {tamanhos}." },
    { "type": "setting", "setting_type": "text", "id": "titulo4", "label": "Título 4", "default": "Confecção própria RJ" },
    { "type": "setting", "setting_type": "text", "id": "texto4", "label": "Texto 4", "default": "Produzida pela NBG, nascida na comunidade em 2015." }
  ],
  "presets": [{ "name": "NBG · Diferenciais" }]
}
{% endschema %}
