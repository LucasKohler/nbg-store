{% if pages.amount > 1 %}
<nav class="n-pager" aria-label="Páginas">
  {% if pages.previous %}<a class="n-pg" href="{{ pages.previous }}" rel="prev" aria-label="Página anterior">←</a>{% endif %}
  {% for pagina in pages.numbers %}
    {% if pagina.selected %}<span class="n-pg n-on" aria-current="page">{{ pagina.number }}</span>
    {% elseif pagina.number == 1 or pagina.number == pages.amount or (pagina.number >= pages.current - 1 and pagina.number <= pages.current + 1) %}<a class="n-pg" href="{{ pagina.url }}">{{ pagina.number }}</a>
    {% elseif pagina.number == 2 or pagina.number == pages.amount - 1 %}<span class="n-pg n-reticencias" aria-hidden="true">…</span>{% endif %}
  {% endfor %}
  {% if pages.next %}<a class="n-pg" href="{{ pages.next }}" rel="next">Próxima →</a>{% endif %}
</nav>
{% endif %}
