const INTERACOES = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos']

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, atalhos, cartao, vazio, linhas, tabela, campo, formulario, faltaConectar, lerInteiro, recarregar, numero, ganho, margem, plural, data, diaCurto, sinal, REDES } = k
  const { periodo, posts, serie, redes: lidas, semData } = await buscarJson(`/api/conteudo?${parametros}`)
  const rede = parametros.get('rede') ?? ''
  const todos = parametros.get('posts') === 'todos'
  const redes = Object.keys(REDES).filter((r) => !rede || r === rede)
  const endereco = (chave, valor) => { const p = new URLSearchParams(parametros); if (valor) p.set(chave, valor); else p.delete(chave); return `#conteudo${String(p) && `?${p}`}` }
  const metrica = ({ total, ganho: g }) => criar('span', {}, numero(total), g ? criar('span', { class: `apagado ${sinal(g) ?? ''}` }, ` (${ganho(g)})`) : '')
  const daRede = (r) => serie.filter((d) => d.rede === r)
  const total = lidas.reduce((s, r) => s + r.posts, 0)
  const cartaoDaRede = (r) => {
    const l = lidas.find((x) => x.rede === r)
    const dado = (nome, valor) => criar('div', {}, criar('p', { class: 'apagado' }, nome), criar('p', { class: 'kpi' }, valor))
    return criar('section', { class: 'cartao c4' }, criar('h2', { class: `ponto-cor ${r}` }, REDES[r]), l ? [
      l.posts ? criar('div', { class: 'entre' }, dado(todos ? 'Posts' : 'Posts publicados', numero(l.posts)), dado('Views até hoje', numero(l.views)), dado('Engajamento', margem(l.engajamento)))
        : criar('p', { class: 'vazio' }, 'Nenhum post publicado neste período.'),
      criar('p', { class: 'apagado' }, !l.desde ? 'Crescimento: a rede ainda não informou as views.' : l.ganho === null ? `Crescimento: ainda sem duas leituras neste período. Medindo desde ${data(l.desde)}.`
        : `Crescimento no período, com os posts antigos: ${ganho(l.ganho)} views.${l.desde > periodo.de ? ` Medindo desde ${data(l.desde)}.` : ''}`),
    ] : criar('p', { class: 'vazio' }, 'Nenhum post lido ainda. ', criar('a', { href: r === 'tiktok' ? para('importar', { envio: 'videos tiktok' }) : para('ajustes', { aba: 'conexoes' }) }, r === 'tiktok' ? 'Enviar números' : 'Ver conexão')))
  }
  const comAnuncio = posts.some((p) => p.metricas.views_com_anuncio.total !== null)
  const comGrafico = redes.filter((r) => daRede(r).length > 1)
  por(area,
    cabecalho('Conteúdo', filtroDePeriodo(parametros, ir, { canal: false })),
    atalhos('Rede', [['Todas', endereco('rede', ''), !rede], ...Object.entries(REDES).map(([r, nome]) => [nome, endereco('rede', r), rede === r])]),
    atalhos('Quais posts', [['Publicados no período', endereco('posts', ''), !todos], ['Todos os posts', endereco('posts', 'todos'), todos]]),
    criar('div', { class: 'grade' }, redes.map(cartaoDaRede)),
    comGrafico.length > 0 && cartao('Views ganhas por dia', { lado: 'cada rede na sua escala' }, comGrafico.map((r) => {
      const dias = daRede(r)
      return criar('div', {}, criar('h3', { class: `ponto-cor ${r}` }, REDES[r]), linhas({
        rotulo: `Views ganhas por dia no ${REDES[r]}. Use as setas para trocar de dia.`, cheia: true, altura: 150, dias: dias.map((d) => diaCurto(d.dia)), series: [{ valores: dias.map((d) => d.views), classe: r }],
        eixo: (v) => numero(Math.round(v)), frase: (i) => [criar('strong', {}, diaCurto(dias[i].dia)), `${ganho(dias[i].views)} views`],
      }))
    })),
    cartao('Seus posts', { lado: plural(total, 'post', 'posts') },
      semData > 0 && criar('p', { class: 'apagado' }, `${plural(semData, 'post', 'posts')} sem data de publicação: só em "Todos os posts".`),
      posts.length ? [criar('p', { class: 'apagado' }, ['Último total informado pela rede e, entre parênteses, quanto cresceu no período.',
        total > posts.length && `Mostrando os ${posts.length} ${todos && serie.length ? 'que mais cresceram' : 'com mais views'}.`,
        comAnuncio && '"Com anúncio" é o total de views do Instagram com os anúncios; as outras colunas não contam anúncio.'].filter(Boolean).join(' ')),
        tabela('Posts', [['Post'], ['Rede'], ['Data'], ['Views', true], comAnuncio && ['Com anúncio', true], ['Curtidas', true], ['Comentários', true], ['Compart.', true], ['Salvos', true], ['Alcance', true]].filter(Boolean),
          posts.map((p) => [criar('a', { href: para('post', { id: p.id }) }, p.titulo || 'Post sem título'), criar('span', { class: `ponto-cor ${p.rede}` }, REDES[p.rede]), data(p.publicadoEm),
            ...['views', ...(comAnuncio ? ['views_com_anuncio'] : []), ...INTERACOES, 'alcance'].map((m) => metrica(p.metricas[m]))]))] : vazio(todos ? 'Nenhum post lido ainda neste filtro.' : 'Nenhum post publicado neste período.')),
    cartao('Números do TikTok', { lado: criar('a', { href: para('importar', { envio: 'videos tiktok' }) }, 'Enviar vários de uma vez') },
      criar('p', { class: 'apagado' }, 'Uma vez por semana, copie os números do aplicativo. O mesmo link soma ao histórico do post.'),
      formulario([
        campo('Link do vídeo', 'link', { type: 'url', placeholder: 'https://www.tiktok.com/@perfil/video/…' }),
        campo('Título (opcional)', 'titulo', { maxlength: 120 }), campo('Publicado em (opcional)', 'publicadoEm', { type: 'date' }),
        ...[['Views', 'views'], ['Curtidas', 'curtidas'], ['Comentários', 'comentarios'], ['Compartilhamentos', 'compartilhamentos']]
          .map(([rotulo, nome]) => campo(rotulo, nome, { inputmode: 'numeric' })),
      ], 'Gravar números', (d) => buscarJson('/api/conteudo/tiktok', {
        link: d.link, titulo: d.titulo, publicadoEm: d.publicadoEm || null, views: lerInteiro(d.views),
        // Vazio é "não informado"; texto que não é número o servidor recusa
        ...Object.fromEntries(['curtidas', 'comentarios', 'compartilhamentos'].map((m) => [m, d[m].trim() ? lerInteiro(d[m]) ?? '' : null])),
      }), recarregar)),
    faltaConectar([['Quanto do vídeo foi visto, de onde vieram as views e seguidores', 'Entram na próxima etapa. No TikTok, só digitando ou importando.']]),
  )
}
