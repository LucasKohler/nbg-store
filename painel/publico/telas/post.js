const METRICAS = { curtidas: 'Curtidas', comentarios: 'Comentários', compartilhamentos: 'Compart.', salvos: 'Salvos', alcance: 'Alcance' }

export async function montar(area, { criar, por, buscarJson, parametros, para, cabecalho, cartao, vazio, variacao, etiqueta, tabela, linhas, numero, margem, data, diaCurto, plural, REDES }) {
  const p = await buscarJson(`/api/conteudo/post?${parametros}`)
  const ultima = p.leituras.at(-1)
  const conhecido = (m) => p.leituras.findLast((l) => l[m] !== null)?.[m] ?? null
  const views = conhecido('views')
  const interacoes = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos'].map(conhecido).filter((v) => v !== null)
  const topo = cabecalho(p.titulo || 'Post sem título', /^https?:\/\//i.test(p.link) && criar('a', { class: 'btn', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, `Abrir no ${REDES[p.rede]}`))
  topo.prepend(criar('a', { class: 'btn', href: para('conteudo'), 'data-icone': 'arrow_back' }, 'Conteúdo'))
  const comViews = p.leituras.filter((l) => l.views !== null)
  const kpi = (nome, valor, ...resto) => criar('section', { class: 'cartao kpi-cartao c4' }, criar('h2', {}, nome), criar('p', { class: 'kpi' }, valor), resto)
  por(area,
    topo,
    criar('p', { class: 'apagado' }, criar('span', { class: `ponto-cor ${p.rede}` }, REDES[p.rede]), `. Publicado em ${data(p.publicadoEm)}.${ultima ? ` Lido em ${data(ultima.dia)}.` : ''}`),
    criar('div', { class: 'grade' },
      kpi('Views', numero(views), p.media && [variacao(views, p.media.views), criar('p', { class: 'apagado' }, `média dos seus outros ${plural(p.media.posts, 'post', 'posts')}: ${numero(p.media.views)}`)]),
      kpi('Engajamento', views && interacoes.length ? margem(interacoes.reduce((s, v) => s + v, 0) / views) : 'sem dado', criar('p', { class: 'apagado' }, 'curtidas, comentários, compartilhamentos e salvos, por view')),
      kpi('Alcance', numero(conhecido('alcance')))),
    cartao('Total de views, dia a dia', {}, comViews.length > 1 ? linhas({
      rotulo: 'Total de views em cada leitura. Use as setas para trocar de dia.', cheia: true, dias: comViews.map((l) => diaCurto(l.dia)), series: [{ valores: comViews.map((l) => l.views), classe: p.rede }],
      eixo: (v) => numero(Math.round(v)), frase: (i) => [criar('strong', {}, diaCurto(comViews[i].dia)), `${numero(comViews[i].views)} views`],
    }) : vazio('O gráfico aparece a partir da segunda leitura.')),
    p.leituras.length > 0 && cartao('Leituras', {}, tabela('Leituras do post', [['Dia'], ['Views', true], ...Object.values(METRICAS).map((n) => [n, true])],
      [...p.leituras].reverse().map((l) => [criar('span', {}, data(l.dia), l.digitado ? etiqueta('digitado') : ''), numero(l.views), ...Object.keys(METRICAS).map((m) => numero(l[m]))]))),
  )
}
