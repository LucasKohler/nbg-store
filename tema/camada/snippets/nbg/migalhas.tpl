{# Parâmetro: atual #}
<nav class="n-crumb" aria-label="Você está em"><div class="n-wrap"><a href="{{ store.url }}">Início</a><span>/</span>{% if breadcrumbs %}{% for m in breadcrumbs %}{% if not m.last %}<a href="{{ m.url }}">{{ m.name }}</a><span>/</span>{% endif %}{% endfor %}{% endif %}<b aria-current="page">{{ atual }}</b></div></nav>
