const METRICAS = { curtidas: 'Curtidas', comentarios: 'Comentários', compartilhamentos: 'Compart.', salvos: 'Salvos', alcance: 'Alcance' }
const COM_ANUNCIO = { views: 'Views', alcance: 'Alcance', curtidas: 'Curtidas', comentarios: 'Comentários' }

export async function montar(area, { criar, por, buscarJson, parametros, para, cabecalho, cartao, vazio, variacao, etiqueta, tabela, linhas, miniatura, campo, aviso, recarregar, numero, ganho, margem, data, diaCurto, plural, REDES }) {
  const p = await buscarJson(`/api/conteudo/post?${parametros}`)
  const ultima = p.leituras.at(-1)
  const conhecido = (m) => p.leituras.findLast((l) => l[m] !== null)?.[m] ?? null
  const views = conhecido('views')
  // Os dois lados saem da mesma leitura, para a diferença não misturar dias
  const completa = p.leituras.findLast((l) => Object.keys(COM_ANUNCIO).some((m) => l[`${m}_com_anuncio`] !== null))
  const interacoes = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos'].map(conhecido).filter((v) => v !== null)
  const topo = cabecalho(p.titulo || 'Post sem título', /^https?:\/\//i.test(p.link) && criar('a', { class: 'btn', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, `Abrir no ${REDES[p.rede]}`))
  topo.prepend(criar('a', { class: 'btn', href: para('conteudo'), 'data-icone': 'arrow_back' }, 'Conteúdo'))
  const mensagem = criar('p', { class: 'mensagem', role: 'status' })
  // A lista vai inteira: um segundo clique antes de a tela ser refeita mandaria a antiga
  let gravando = false
  const travar = (sim) => {
    gravando = sim
    for (const b of mensagem.parentNode.querySelectorAll('li button')) b.disabled = sim
  }
  const gravar = async (pecas) => {
    if (gravando) return
    travar(true)
    try {
      await buscarJson('/api/conteudo/post/pecas', { post: p.id, pecas })
      await recarregar()
    } catch (erro) {
      travar(false)
      mensagem.textContent = erro.message
      mensagem.className = 'mensagem negativo'
    }
  }
  const ligadas = p.pecas.map((x) => x.id)
  const item = (peca) => {
    const ligada = ligadas.includes(peca.id)
    const verbo = ligada ? 'Tirar' : 'Ligar'
    return criar('li', {}, criar('span', { class: 'com-foto' }, miniatura(peca), criar('a', { href: para('peca', { id: peca.id }) }, peca.nome)),
      criar('button', { class: 'btn', type: 'button', disabled: gravando, 'aria-label': `${verbo} ${peca.nome}`, onclick: () => gravar(ligada ? ligadas.filter((id) => id !== peca.id) : [...ligadas, peca.id]) }, verbo))
  }
  const achadas = criar('div', { role: 'status' })
  const buscar = async (texto) => {
    const { pecas } = await buscarJson(`/api/pecas?${new URLSearchParams({ busca: texto })}`)
    achadas.replaceChildren(pecas.length ? criar('ul', { class: 'lista' }, pecas.map(item)) : vazio('Nenhuma peça com esse nome.'))
  }
  const { vendas } = p
  const comViews = p.leituras.filter((l) => l.views !== null)
  const kpi = (nome, valor, ...resto) => criar('section', { class: 'cartao kpi-cartao c4' }, criar('h2', {}, nome), criar('p', { class: 'kpi' }, valor), resto)
  por(area,
    topo,
    criar('p', { class: 'apagado' }, criar('span', { class: `ponto-cor ${p.rede}` }, REDES[p.rede]), `. Publicado em ${data(p.publicadoEm)}.${ultima ? ` Lido em ${data(ultima.dia)}.` : ''}`),
    criar('div', { class: 'grade' },
      kpi('Views', numero(views), p.media && [variacao(views, p.media.views), criar('p', { class: 'apagado' }, `média dos seus outros ${plural(p.media.posts, 'post', 'posts')}: ${numero(p.media.views)}`)]),
      kpi('Engajamento', views && interacoes.length ? margem(interacoes.reduce((s, v) => s + v, 0) / views) : 'sem dado', criar('p', { class: 'apagado' }, 'curtidas, comentários, compartilhamentos e salvos, por view')),
      kpi('Alcance', numero(conhecido('alcance')))),
    p.rede === 'instagram' && cartao('Com e sem anúncio', { lado: completa && `lido em ${data(completa.dia)}` }, completa ? [
      tabela('Com e sem anúncio', [['Número'], ['Sem anúncio', true], ['Com anúncio', true], ['Diferença', true]], Object.entries(COM_ANUNCIO).map(([m, nome]) => {
        const [sem, com] = [completa[m], completa[`${m}_com_anuncio`]]
        return [nome, numero(sem), numero(com), sem === null || com === null ? 'sem dado' : ganho(com - sem)]
      })),
      criar('p', { class: 'apagado' }, 'Os outros números desta tela não contam anúncio. "Com anúncio" também soma o que veio do Facebook, e quem viu o post e o anúncio pode contar duas vezes no alcance.'),
    ] : vazio('O Instagram ainda não informou os números com anúncio deste post.')),
    cartao('Peças deste post', { lado: ligadas.length > 0 && plural(ligadas.length, 'peça', 'peças') },
      p.pecas.length ? criar('ul', { class: 'lista' }, p.pecas.map(item)) : vazio('Nenhuma peça ligada. Escolha as peças que o post mostrou.'),
      p.sugestoes.length > 0 && [criar('h3', {}, 'Sugestões pelo título'), criar('ul', { class: 'lista' }, p.sugestoes.map(item))],
      criar('form', { onsubmit(evento) { evento.preventDefault(); buscar(new FormData(this).get('busca')).catch((erro) => achadas.replaceChildren(aviso('ruim', erro.message))) } },
        campo('Buscar peça', 'busca', { type: 'search', maxlength: 100 }), criar('button', { class: 'btn', type: 'submit' }, 'Buscar')),
      achadas, mensagem),
    ligadas.length > 0 && cartao('Vendas destas peças', { lado: vendas && vendas.dias < 7 && `${vendas.dias} de 7 dias` }, vendas ? [
      criar('div', { class: 'grade' }, [['antes', 'antes do post'], ['depois', 'a partir do post']].map(([chave, texto]) => criar('div', { class: 'c4' },
        criar('p', { class: 'kpi' }, plural(vendas[chave], 'unidade', 'unidades')), criar('p', { class: 'apagado' }, `${plural(vendas.dias, 'dia', 'dias')} ${texto}`)))),
      criar('p', { class: 'apagado' }, 'Conta todos os canais. A comparação não prova que a venda veio do post.'),
    ] : vazio(p.publicadoEm ? 'O painel não tem pedidos da semana anterior a este post.' : 'Sem a data de publicação, não dá para comparar.')),
    cartao('Total de views, dia a dia', {}, comViews.length > 1 ? linhas({
      rotulo: 'Total de views em cada leitura. Use as setas para trocar de dia.', cheia: true, dias: comViews.map((l) => diaCurto(l.dia)), series: [{ valores: comViews.map((l) => l.views), classe: p.rede }],
      eixo: (v) => numero(Math.round(v)), frase: (i) => [criar('strong', {}, diaCurto(comViews[i].dia)), `${numero(comViews[i].views)} views`],
    }) : vazio('O gráfico aparece a partir da segunda leitura.')),
    p.leituras.length > 0 && cartao('Leituras', {}, tabela('Leituras do post', [['Dia'], ['Views', true], ...Object.values(METRICAS).map((n) => [n, true])],
      [...p.leituras].reverse().map((l) => [criar('span', {}, data(l.dia), l.digitado ? etiqueta('digitado') : ''), numero(l.views), ...Object.keys(METRICAS).map((m) => numero(l[m]))]))),
  )
}
