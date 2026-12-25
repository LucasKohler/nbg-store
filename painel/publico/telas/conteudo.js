const INTERACOES = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos']

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, atalhos, cartao, vazio, linhas, tabela, campo, formulario, faltaConectar, lerInteiro, recarregar, numero, ganho, margem, plural, diaCurto, sinal, REDES } = k
  const { posts, serie } = await buscarJson(`/api/conteudo?${parametros}`)
  const rede = parametros.get('rede') ?? ''
  const redes = Object.keys(REDES).filter((r) => !rede || r === rede)
  const endereco = (valor) => { const p = new URLSearchParams(parametros); if (valor) p.set('rede', valor); else p.delete('rede'); return `#conteudo${String(p) && `?${p}`}` }
  const metrica = ({ total, ganho: g }) => criar('span', {}, numero(total), g ? criar('span', { class: `apagado ${sinal(g) ?? ''}` }, ` (${ganho(g)})`) : '')
  const daRede = (r) => serie.filter((d) => d.rede === r)
  const somar = (lista) => lista.reduce((s, v) => s + (v ?? 0), 0)
  const cartaoDaRede = (r) => {
    const lista = posts.filter((p) => p.rede === r && p.metricas.views.total && INTERACOES.some((m) => p.metricas[m].total !== null))
    const dias = daRede(r)
    const views = somar(lista.map((p) => p.metricas.views.total))
    const dado = (nome, valor) => criar('div', {}, criar('p', { class: 'apagado' }, nome), criar('p', { class: 'kpi' }, valor))
    return criar('section', { class: 'cartao c4' }, criar('h2', { class: `ponto-cor ${r}` }, REDES[r]), posts.some((p) => p.rede === r) ? criar('div', { class: 'entre' },
      dado('Views no período', dias.length ? numero(somar(dias.map((d) => d.views))) : 'sem dado'), dado('Posts', numero(posts.filter((p) => p.rede === r).length)),
      dado('Engajamento', views ? margem(somar(lista.flatMap((p) => INTERACOES.map((m) => p.metricas[m].total))) / views) : 'sem dado'))
      : criar('p', { class: 'vazio' }, 'Nenhum post lido ainda. ', criar('a', { href: r === 'tiktok' ? para('importar', { envio: 'videos tiktok' }) : para('ajustes', { aba: 'conexoes' }) }, r === 'tiktok' ? 'Enviar números' : 'Ver conexão')))
  }
  const comAnuncio = posts.some((p) => p.metricas.views_com_anuncio.total !== null)
  const comGrafico = redes.filter((r) => daRede(r).length > 1)
  por(area,
    cabecalho('Conteúdo', filtroDePeriodo(parametros, ir, { canal: false })),
    atalhos('Rede', [['Todas', endereco(''), !rede], ...Object.entries(REDES).map(([r, nome]) => [nome, endereco(r), rede === r])]),
    criar('div', { class: 'grade' }, redes.map(cartaoDaRede)),
    comGrafico.length > 0 && cartao('Views ganhas por dia', { lado: 'cada rede na sua escala' }, comGrafico.map((r) => {
      const dias = daRede(r)
      return criar('div', {}, criar('h3', { class: `ponto-cor ${r}` }, REDES[r]), linhas({
        rotulo: `Views ganhas por dia no ${REDES[r]}. Use as setas para trocar de dia.`, cheia: true, altura: 150, dias: dias.map((d) => diaCurto(d.dia)), series: [{ valores: dias.map((d) => d.views), classe: r }],
        eixo: (v) => numero(Math.round(v)), frase: (i) => [criar('strong', {}, diaCurto(dias[i].dia)), `${ganho(dias[i].views)} views`],
      }))
    })),
    cartao('Seus posts', { lado: plural(posts.length, 'post', 'posts') },
      posts.length ? [criar('p', { class: 'apagado' }, `Total do post e, entre parênteses, quanto cresceu no período.${posts.length === 100 ? ' Mostrando os 100 que mais cresceram. Filtre por rede para ver outros.' : ''}${comAnuncio ? ' "Com anúncio" é o total de views do Instagram com os anúncios; as outras colunas não contam anúncio.' : ''}`),
        tabela('Posts', [['Post'], ['Rede'], ['Data'], ['Views', true], comAnuncio && ['Com anúncio', true], ['Curtidas', true], ['Comentários', true], ['Compart.', true], ['Salvos', true], ['Alcance', true]].filter(Boolean),
          posts.map((p) => [criar('a', { href: para('post', { id: p.id }) }, p.titulo || 'Post sem título'), criar('span', { class: `ponto-cor ${p.rede}` }, REDES[p.rede]), diaCurto(p.publicadoEm),
            ...['views', ...(comAnuncio ? ['views_com_anuncio'] : []), ...INTERACOES, 'alcance'].map((m) => metrica(p.metricas[m]))]))] : vazio('Nenhum post lido ainda neste filtro.')),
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
