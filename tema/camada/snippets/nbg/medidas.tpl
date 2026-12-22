{# Tabela de medidas. Parâmetro: linhas ("P 55 73 23; M 58 75 24"), em centímetros #}
<div class="n-tabela-rolo"><table class="n-tabela n-tabular">
  <thead><tr><th scope="col">Tamanho</th><th scope="col">Largura (cm)</th><th scope="col">Comprimento (cm)</th><th scope="col">Manga (cm)</th></tr></thead>
  <tbody>
    {% for linha in linhas | split(';') %}{% set c = linha | trim | split(' ') %}
      {% if c | length >= 4 %}<tr data-tamanho="{{ c[0] }}"><th scope="row">{{ c[0] }}</th><td>{{ c[1] }}</td><td>{{ c[2] }}</td><td>{{ c[3] }}</td></tr>{% endif %}
    {% endfor %}
  </tbody>
</table></div>
