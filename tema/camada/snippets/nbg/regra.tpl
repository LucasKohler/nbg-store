{#- Regras que valem no painel da Nuvemshop. Nada aqui é digitado no tema.
    regra: pix (%) · parcelas (sem juros) · frete (centavos) · frete-valor (R$ 350) · frete-curto (celular e cards) · frete-regioes (25000:30000) · combo (2:10,3:15,5:20) · combo-texto · combo-faixas · combo-gratis (só quando a maior faixa vale 1 peça ou mais)
    peca: produto, para a regra dele. Sem peca, vale o que serve para a loja toda. Sem regra ativa, sai 0 ou vazio. -#}
{%- set pecas = peca ? [peca] : (sections.primary.products | take(12)) -%}
{%- if regra | slice(0, 5) == 'frete' -%}
  {%- set m = cart.free_shipping.min_price_free_shipping -%}
  {%- if m.is_free and m.min_price_raw > 0 -%}
    {#- O valor do país vem do painel. O do Sul e Sudeste a Nuvemshop não informa ao tema: vem de Configurações do tema → NBG -#}
    {%- set perto = settings.nbg_frete_sul_sudeste * 100 -%}{%- set longe = m.min_price_raw -%}
    {%- set regional = perto > 0 and longe > perto -%}
    {#- O tamanho, e não o valor: CEP de São Paulo começa com 0, que o Twig lê como vazio -#}
    {%- set cep = cart.shipping_zipcode | default('') | slice(0, 1) -%}{%- set tem_cep = cep | length > 0 -%}
    {%- set minimo = m.min_price_raw -%}
    {#- CEP de 4 a 7 é Norte, Nordeste e Centro-Oeste. Sem CEP vale o maior, para a barra não prometer antes da hora -#}
    {%- if regional -%}{%- set minimo = longe -%}{%- if tem_cep and '4567' | split(cep) | length == 1 -%}{%- set minimo = perto -%}{%- endif -%}{%- endif -%}
    {%- if regra == 'frete' -%}{{ minimo }}
    {%- elseif regra == 'frete-regioes' -%}{{ regional ? perto ~ ':' ~ longe : '' }}
    {%- else -%}
      {%- set valor = (regional and not tem_cep ? perto : minimo) | money | split('R$') | join('R$ ') | split(',00') | join('') | trim -%}
      {%- if not regional or tem_cep -%}{{ valor }}
      {%- elseif regra == 'frete-curto' -%}{{ valor }} no Sul e Sudeste
      {%- else -%}{{ valor }} (Sul e Sudeste) ou {{ longe | money | split('R$') | join('R$ ') | split(',00') | join('') | trim }} (demais regiões){%- endif -%}
    {%- endif -%}
  {%- elseif regra == 'frete' -%}0{%- endif -%}
{%- elseif regra == 'pix' -%}
  {%- set maior = 0 -%}
  {%- for p in pecas -%}{%- if 'pix' in p.maxPaymentDiscount.paymentProviderName | default('') | lower and p.maxPaymentDiscount.value > maior -%}{%- set maior = p.maxPaymentDiscount.value + 0 -%}{%- endif -%}{%- endfor -%}
  {{- maior -}}
{%- elseif regra == 'parcelas' -%}
  {%- set maior = 0 -%}
  {%- for p in pecas -%}{%- set sem_juros = p.get_max_installments(false) -%}{%- if sem_juros and sem_juros.installment > maior -%}{%- set maior = sem_juros.installment -%}{%- endif -%}{%- endfor -%}
  {{- maior > 1 ? maior : 0 -}}
{%- else -%}
  {%- set lista = '' -%}{%- set faixas = '' -%}{%- set leve = '' -%}{%- set de = 0 -%}{%- set ate = 0 -%}{%- set inicio = 0 -%}{%- set ant = 0 -%}{%- set ant_pct = 0 -%}
  {%- for p in pecas -%}{%- if not lista and not leve -%}
    {%- for d in p.promotions.getQuantityDiscounts -%}{%- if peca or d.hasAllScope or d.isProgressiveDiscount -%}
      {%- if d.isProgressiveDiscount -%}
        {%- set pct = d.getDiscountPercentage + 0 -%}{%- set qtd = d.getBuyQuantity + 0 -%}
        {%- set lista = lista ~ (lista ? ',' : '') ~ qtd ~ ':' ~ pct -%}
        {#- Cada faixa vai até a véspera da próxima: 3 a 4 peças -#}
        {%- if ant > 0 -%}{%- set faixas = faixas ~ ant ~ (qtd - 1 > ant ? ' a ' ~ (qtd - 1) : '') ~ ' peças ' ~ ant_pct ~ '% · ' -%}{%- endif -%}
        {%- set ant = qtd -%}{%- set ant_pct = pct -%}
        {%- if inicio == 0 or qtd < inicio -%}{%- set inicio = qtd -%}{%- endif -%}
        {%- if de == 0 or pct < de -%}{%- set de = pct -%}{%- endif -%}
        {%- if pct > ate -%}{%- set ate = pct -%}{%- endif -%}
      {%- elseif not leve -%}{%- set leve = 'Leve ' ~ d.getBuyQuantity ~ ', pague ' ~ d.getPayQuantity -%}{%- endif -%}
    {%- endif -%}{%- endfor -%}
  {%- endif -%}{%- endfor -%}
  {%- if regra == 'combo' -%}{{ lista }}
  {%- elseif not lista -%}{{ leve }}
  {%- elseif regra == 'combo-faixas' -%}{{ faixas }}{{ ant }}+ peças {{ ant_pct }}% OFF
  {%- elseif regra == 'combo-gratis' -%}{%- if ant * ant_pct >= 100 -%}{{ ant }}+ peças: {{ ant_pct }}% OFF, como se 1 peça saísse de graça{%- endif -%}
  {%- else -%}{{ de == ate ? '' : de ~ '% a ' }}{{ ate }}% OFF a partir de {{ inicio }} peças{%- endif -%}
{%- endif -%}
