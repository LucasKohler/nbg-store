const ORDEM = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'EG', 'XGG', 'EGG', 'G1', 'G2', 'G3', 'G4', 'G5']
const lugar = (t) => (ORDEM.includes(t) ? ORDEM.indexOf(t) : ORDEM.length)

/** Lucro por unidade com outro preço: taxa e imposto acompanham o preço, o resto fica igual. */
export function lucroComPreco({ preco, custo, lucro, proporcional }, novo) {
  const fixo = preco - custo - lucro - preco * proporcional
  const valor = Math.round(novo - custo - fixo - novo * proporcional)
  return { lucro: valor, margem: novo > 0 ? valor / novo : null }
}

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, cartao, aviso, vazio, barras, colunas, campo, proporcao, miniatura, tabela, data, lerDecimal, dinheiro, margem, numero, plural, diaCurto, sinal, CANAIS, TIPOS, REDES } = k
  const p = await buscarJson(`/api/peca?${parametros}`)
  const { unidade: u, vendas } = p
  const topo = cabecalho(p.nome, filtroDePeriodo(parametros, ir))
  topo.prepend(criar('a', { class: 'btn', href: para('produtos'), 'data-icone': 'arrow_back' }, 'Produtos'))
  const ficha = [TIPOS[p.tipo] ?? 'Sem tipo', p.serie].filter(Boolean).join(' · ')
  const posts = cartao('Posts que mostraram esta peça', { lado: p.posts.length > 0 && plural(p.posts.length, 'post', 'posts') }, p.posts.length
    ? tabela('Posts que mostraram esta peça', [['Post'], ['Rede'], ['Data'], ['Views', true]], p.posts.map((post) => [criar('a', { href: para('post', { id: post.id }) }, post.titulo || 'Post sem título'),
      criar('span', { class: `ponto-cor ${post.rede}` }, REDES[post.rede]), post.publicadoEm ? data(post.publicadoEm) : 'sem data', numero(post.views)]))
    : vazio('Nenhum post ligado. Abra um post em Conteúdo e escolha as peças que ele mostrou.'))
  por(area, topo, criar('div', { class: 'com-foto' }, miniatura(p), criar('p', { class: 'apagado' }, `${ficha}${vendas ? ` · ${plural(vendas.unidades, 'vendida', 'vendidas')} · ${dinheiro(vendas.receita)}` : ''}`)))
  if (!vendas) return por(area, cartao('Sem vendas', {}, vazio('Esta peça não vendeu neste período. Escolha um período maior para ver a conta.')), posts)
  const barrasDe = (contagem, nomes) => barras(contagem.map(([chave, n]) => [nomes?.[chave] ?? chave, numero(n), n]))
  const dias = []
  for (let d = Date.parse(p.periodo.de); d <= Date.parse(p.periodo.ate); d += 86_400_000) dias.push(new Date(d).toISOString().slice(0, 10))
  const resultado = criar('p', { role: 'status', class: 'linha-valor' })
  const testar = (texto) => {
    const novo = lerDecimal(texto)
    if (!novo) return resultado.replaceChildren(criar('span', { class: 'apagado' }, 'Digite um preço, como 99,90.'))
    const r = lucroComPreco(u, novo)
    resultado.replaceChildren(criar('strong', { class: `kpi ${sinal(r.lucro) ?? ''}` }, dinheiro(r.lucro)), criar('span', { class: 'apagado' }, `de lucro por unidade, margem de ${margem(r.margem)}. Hoje: ${dinheiro(u.lucro)}.`))
  }
  if (u) testar((u.preco / 100).toFixed(2))
  por(area,
    vendas.incompletas > 0 && aviso('atencao', `${plural(vendas.incompletas, 'unidade está', 'unidades estão')} fora do lucro, porque falta dado no pedido.`, criar('a', { class: 'btn', href: para('pedidos', { situacao: 'incompleto' }) }, 'Completar')),
    u && criar('div', { class: 'grade' },
      cartao('Lucro por unidade', { classe: 'c8', lado: `Preço médio ${dinheiro(u.preco)}` },
        criar('div', { class: 'linha-valor' }, criar('span', { class: `destaque ${sinal(u.lucro) ?? ''}` }, dinheiro(u.lucro)), criar('span', { class: 'apagado' }, `margem de ${margem(u.margem)}`)),
        proporcao('Para onde vai o preço', [{ rotulo: 'Custo da peça', valor: u.custo, classe: 'custo-1' }, { rotulo: 'Taxa, frete, embalagem e imposto', valor: u.preco - u.custo - u.lucro, classe: 'custo-3' }, { rotulo: u.lucro < 0 ? 'Faltou' : 'Sobrou', valor: u.lucro, classe: 'sobrou' }])),
      cartao('Testar um preço', { classe: 'c4', lado: 'só uma simulação' },
        campo('Preço de venda (R$)', 'preco', { inputmode: 'decimal', value: (u.preco / 100).toFixed(2).replace('.', ','), oninput() { testar(this.value) } }), resultado)),
    criar('div', { class: 'grade' },
      cartao('Vendas por tamanho', { lado: plural(vendas.unidades, 'unidade', 'unidades') }, barrasDe(Object.entries(p.tamanhos).sort(([a], [b]) => lugar(a) - lugar(b)))),
      cartao('Vendas por canal', { lado: plural(vendas.unidades, 'unidade', 'unidades') }, barrasDe(Object.entries(p.canais).sort((a, b) => b[1] - a[1]), CANAIS)),
      cartao('Vendas por dia', { classe: 'c12' }, colunas({
        rotulo: 'Unidades vendidas por dia. Use as setas para trocar de dia.', cheia: true, eixo: (v) => (Number.isInteger(v) ? numero(v) : ''),
        itens: dias.map((d) => ({ nome: diaCurto(d), valor: p.dias[d] ?? 0 })), frase: (i) => [criar('strong', {}, diaCurto(dias[i])), plural(p.dias[dias[i]] ?? 0, 'unidade', 'unidades')],
      }))),
    posts,
  )
}
