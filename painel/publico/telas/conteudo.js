const NUMEROS = [['Alcance', 'alcance'], ['Views', 'views'], ['Contas que interagiram', 'contas_engajadas'], ['Interações', 'interacoes'], ['Toques nos botões do perfil', 'toques_no_perfil'], ['Cliques no site', 'cliques_no_site'], ['Começaram a seguir', 'seguiram'], ['Deixaram de seguir', 'deixaram']]
const FORMATOS = { reel: 'Reel', carrossel: 'Carrossel', foto: 'Foto', video: 'Vídeo', ate_3min: 'Até 3 minutos', mais_3min: 'Mais de 3 minutos' }
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const GENEROS = { M: 'Homens', F: 'Mulheres', U: 'Não informado' }
const INTERACOES = ['curtidas', 'comentarios', 'compartilhamentos', 'salvos']

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, atalhos, cartao, vazio, linhas, barras, tabela, campo, formulario, faltaConectar, lerInteiro, recarregar, numero, ganho, margem, plural, data, diaCurto, sinal, REDES } = k
  const [{ periodo, posts, serie, redes: lidas, semData }, { contas, melhores, hoje }] = await Promise.all([buscarJson(`/api/conteudo?${parametros}`), buscarJson(`/api/redes?${parametros}`)])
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
  /** Seguidores e, no Instagram, o que a conta toda fez no período. */
  const daConta = (r) => {
    const c = contas.find((x) => x.rede === r)
    if (!c.lida) return criar('section', { class: 'cartao c4' }, criar('h3', { class: `ponto-cor ${r}` }, `Conta do ${REDES[r]}`), vazio(r === 'tiktok' ? 'O TikTok não entrega estes números ao painel.' : 'Ainda sem leitura da conta.'))
    const somas = NUMEROS.filter(([, m]) => c.somas[m])
    const dias = Math.max(...somas.map(([, m]) => c.somas[m].dias))
    return criar('section', { class: 'cartao c4' }, criar('h3', { class: `ponto-cor ${r}` }, `Conta do ${REDES[r]}`),
      criar('div', {}, criar('p', { class: 'apagado' }, r === 'youtube' ? 'Inscritos' : 'Seguidores'), criar('p', { class: 'kpi' }, numero(c.seguidores)),
        c.seguidoresEm && c.seguidoresEm < (periodo.ate < hoje ? periodo.ate : hoje) && criar('p', { class: 'apagado' }, `Última leitura em ${data(c.seguidoresEm)}.`),
        criar('p', { class: 'apagado' }, c.seguidores === null ? 'A rede não informou este número até aqui.' : c.ganho === null ? `Crescimento: ainda sem duas leituras neste período.${c.desde ? ` Medindo desde ${data(c.desde)}.` : ''}` : `${ganho(c.ganho)} no período${c.desde > periodo.de ? `, medindo desde ${data(c.desde)}` : ''}`)),
      somas.length > 0 && criar('ul', { class: 'lista' }, somas.map(([nome, m]) => criar('li', {}, criar('span', {}, nome, c.somas[m].dias < dias && criar('span', { class: 'apagado' }, ` (só ${plural(c.somas[m].dias, 'dia', 'dias')})`)), criar('strong', {}, numero(c.somas[m].valor))))),
      somas.length > 0 && criar('p', { class: 'apagado' }, `Soma de ${plural(dias, 'dia lido', 'dias lidos')}. Quem viu em dias diferentes conta mais de uma vez no alcance.`))
  }
  const publico = redes.map((r) => contas.find((c) => c.rede === r)).filter((c) => Object.values(c.publico).some((l) => l.partes.length))
  const paises = new Intl.DisplayNames('pt-BR', { type: 'region' })
  const pais = (codigo) => { try { return paises.of(codigo) } catch { return codigo } }
  const parteDoPublico = (titulo, { em, partes: lista }, nome, comParte) => {
    const total = lista.reduce((s, p) => s + p.valor, 0)
    return lista.length > 0 && cartao(titulo, { lado: `seguidores do Instagram em ${data(em)}` }, barras(lista.slice(0, 7).map((p) => [nome(p.nome), `${numero(p.valor)}${comParte ? ` · ${margem(p.valor / total)}` : ''}`, p.valor])))
  }
  /** O grupo com a maior mediana, só entre os que têm posts suficientes. */
  const melhor = (grupos, nome) => {
    const bons = grupos.filter((g) => g.mediana !== null)
    if (bons.length < 2) return 'poucos dados'
    const maior = Math.max(...bons.map((g) => g.mediana))
    const [g, ...iguais] = bons.filter((b) => b.mediana === maior)
    if (iguais.length) return `empate: ${[g, ...iguais].map((b) => nome(b.nome)).join(', ')} (${numero(Math.round(maior))} views)`
    return `${nome(g.nome)} (${numero(Math.round(maior))} views, ${plural(g.casos, 'post', 'posts')})`
  }
  const quando = (n) => `${n * 4}h às ${n * 4 + 4}h`
  const comPosts = melhores.filter((m) => redes.includes(m.rede) && m.posts)
  const grupos = (m) => [['Horário', m.faixas, quando], ['Dia', m.semana, (n) => SEMANA[n]], ['Formato', m.formatos, (n) => FORMATOS[n]]]
  const comAnuncio = posts.some((p) => p.metricas.views_com_anuncio.total !== null)
  const comGrafico = redes.filter((r) => daRede(r).length > 1)
  por(area,
    cabecalho('Conteúdo', filtroDePeriodo(parametros, ir, { canal: false })),
    atalhos('Rede', [['Todas', endereco('rede', ''), !rede], ...Object.entries(REDES).map(([r, nome]) => [nome, endereco('rede', r), rede === r])]),
    atalhos('Quais posts', [['Publicados no período', endereco('posts', ''), !todos], ['Todos os posts', endereco('posts', 'todos'), todos]]),
    criar('div', { class: 'grade' }, redes.map(cartaoDaRede)),
    criar('div', { class: 'grade' }, criar('div', { class: 'cartao-topo c12' }, criar('h2', {}, 'Suas contas')), redes.map(daConta),
      publico.flatMap((c) => [parteDoPublico('Idade do público', { ...c.publico.idade, partes: [...c.publico.idade.partes].sort((a, b) => a.nome.localeCompare(b.nome)) }, (n) => `${n} anos`, true), parteDoPublico('Gênero do público', c.publico.genero, (n) => GENEROS[n] ?? n, true), parteDoPublico('Cidades do público', c.publico.cidade, (n) => n), parteDoPublico('Países do público', c.publico.pais, pais)]),
      cartao('Quando e o que postar', { classe: 'c12', lado: 'todos os posts lidos, e não só os do período' }, comPosts.length ? [
        tabela('Melhor horário, dia e formato por rede', [['Rede'], ['Melhor horário'], ['Melhor dia'], ['Melhor formato']], comPosts.map((m) => [criar('span', { class: `ponto-cor ${m.rede}` }, REDES[m.rede]), ...grupos(m).map(([, lista, nome]) => melhor(lista, nome))])),
        criar('p', { class: 'apagado' }, 'Compara a mediana de views: metade dos posts do grupo teve isso ou mais. Só entram grupos com 20 posts ou mais, publicados há pelo menos 7 dias e com views informadas pela rede. É uma pista, e não uma prova: o assunto do post pesa mais.'),
        comPosts.map((m) => criar('details', {}, criar('summary', {}, `Ver todos os grupos do ${REDES[m.rede]}`), tabela(`Views por grupo no ${REDES[m.rede]}`, [['Grupo'], ['Posts', true], ['Mediana de views', true]],
          grupos(m).flatMap(([, lista, nome]) => lista.map((g) => [nome(g.nome), numero(g.casos), g.mediana === null ? 'poucos dados' : numero(Math.round(g.mediana))]))))),
      ] : vazio('Nenhum post com views para comparar.'))),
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
    faltaConectar([['Quanto do vídeo foi visto e de onde vieram as views', 'O painel ainda não lê estes números.']]),
  )
}
