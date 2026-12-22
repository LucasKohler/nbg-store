{% set s = section.settings %}
<div class="nbg">
  <section class="n-story">
    <div class="n-wrap">
      <h2 class="n-display" data-rev="titulo">{{ s.titulo }}</h2>
      <div data-rev><p>{{ s.texto }}</p><a href="{{ s.link ? s.link : store.contact_url }}">Conheça a nossa história →</a></div>
    </div>
  </section>
  <div class="n-wave" aria-hidden="true"><svg viewBox="0 0 2880 70" preserveAspectRatio="none"><path d="M0 0H2880V35C2640 75 2400 75 2160 45S1680 5 1440 35C1200 75 960 75 720 45S240 5 0 35Z"/></svg></div>
</div>
{% schema %}
{
  "name": "NBG · História",
  "class": "section-nbg",
  "settings": [
    { "type": "setting", "setting_type": "text", "id": "titulo", "label": "Título", "default": "Nascidos na comunidade em 2015" },
    { "type": "setting", "setting_type": "text", "id": "texto", "label": "Texto", "default": "Começamos em lives de League of Legends e juntamos centenas de pessoas no Rio para assistir à final do CBLOL. Desde 2024, essa turma veste a nossa própria confecção." },
    { "type": "setting", "setting_type": "url", "id": "link", "label": "Página da história" }
  ],
  "presets": [{ "name": "NBG · História" }]
}
{% endschema %}
