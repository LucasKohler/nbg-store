{# Ícones do v5. Parâmetros: nome, tamanho #}
{% set t = tamanho | default(24) %}
<svg class="n-svg" width="{{ t }}" height="{{ t }}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{{ traco | default(2) }}" aria-hidden="true" focusable="false">
{%- if nome == 'busca' %}<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>
{%- elseif nome == 'conta' %}<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/>
{%- elseif nome == 'sacola' %}<path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>
{%- elseif nome == 'menu' %}<path d="M4 7h16M4 12h16M4 17h16"/>
{%- elseif nome == 'fechar' %}<path d="M5 5l14 14M19 5L5 19"/>
{%- elseif nome == 'algodao' %}<path pathLength="1" d="M12 3c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z"/>
{%- elseif nome == 'estampa' %}<rect pathLength="1" x="4" y="3" width="16" height="18"/><path pathLength="1" d="M8 8h8M8 12h8M8 16h5"/>
{%- elseif nome == 'camiseta' %}<path pathLength="1" d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>
{%- elseif nome == 'local' %}<path pathLength="1" d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle pathLength="1" cx="12" cy="10" r="2.5"/>
{%- elseif nome == 'troca' %}<path pathLength="1" d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2"/><path pathLength="1" d="M20 4v5h-5M4 20v-5h5"/>
{%- elseif nome == 'cartao' %}<rect pathLength="1" x="3" y="6" width="18" height="12"/><path pathLength="1" d="M3 10h18"/>
{%- elseif nome == 'pix' %}<path pathLength="1" d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>
{%- elseif nome == 'conversa' %}<path pathLength="1" d="M4 5h16v11H9l-5 4z"/>
{%- endif %}</svg>
