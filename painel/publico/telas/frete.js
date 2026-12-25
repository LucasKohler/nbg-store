import { baixarPlanilha } from './financeiro.js'

// Cada estado em um bloco, perto de onde fica no mapa: [linha, coluna]
const LUGARES = {
  RR: [1, 3], AP: [1, 4], AM: [2, 2], PA: [2, 3], MA: [2, 4], CE: [2, 5], RN: [2, 6], AC: [3, 1], RO: [3, 2], TO: [3, 3], PI: [3, 4], PE: [3, 5], PB: [3, 6],
  MT: [4, 2], GO: [4, 3], BA: [4, 4], SE: [4, 5], AL: [4, 6], MS: [5, 2], DF: [5, 3], MG: [5, 4], ES: [5, 5], PR: [6, 2], SP: [6, 3], RJ: [6, 4], SC: [7, 2], RS: [8, 2],
}
const MEDIDAS = {
  '': ['Frete total', (g) => g.frete.total], loja: ['Loja pagou', (g) => g.frete.loja], medio: ['Frete médio', (g) => g.frete.medio], vendas: ['Vendas', (g) => g.vendas], pedidos: ['Pedidos', (g) => g.pedidos],
}

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, comparacao, cartao, aviso, vazio, variacao, proporcao, colunas, tabela, atalhos, lucroDe, nomeDoMes, dinheiro, margem, numero, plural, diaCurto, sinal, CANAIS, ESTADOS } = k
  const { hoje, periodo, atual, antes, regioes, meses, comparar, maiores, outros } = await buscarJson(`/api/frete?${parametros}`)
  const { frete } = atual
  const estados = regioes.flatMap((r) => r.estados)
  const nomeDe = (uf) => ESTADOS[uf] ?? 'Sem estado'
  const parte = (valor, de) => (de > 0 && valor !== null ? valor / de : null)
  const semVenda = () => vazio('Nenhuma venda do site neste período.')
  // Negativo é o cliente ter pago mais que o custo do envio
  const daLoja = (valor) => (valor < 0 ? `sobrou ${dinheiro(-valor)}` : dinheiro(valor))

  const kpi = (nome, valor, agora, passado, nota, custo) => criar('section', { class: 'cartao kpi-cartao' }, criar('h2', {}, nome), criar('p', { class: 'kpi' }, valor),
    variacao(agora, passado, { custo, cor: custo }), antes && criar('p', { class: 'apagado' }, `antes: ${dinheiro(passado)}`), nota && criar('p', { class: 'apagado' }, nota))
  const numeros = criar('div', { class: 'numeros' },
    criar('section', { class: 'cartao kpi-cartao' }, criar('h2', {}, 'A loja pagou'),
      criar('div', { class: 'linha-valor' }, criar('p', { class: 'destaque' }, daLoja(frete.loja)), frete.total > 0 && criar('span', { class: 'apagado' }, `${margem(parte(frete.loja, frete.total))} do frete total`)),
      criar('div', { class: 'linha-valor' }, variacao(frete.loja, antes?.frete.loja, { custo: true }), antes && criar('span', { class: 'apagado' }, `antes: ${daLoja(antes.frete.loja)}`)),
      criar('p', { class: 'apagado' }, `Em ${numero(frete.comLoja)} de ${plural(atual.pedidos, 'pedido', 'pedidos')}.${atual.vendas > 0 ? ` É ${margem(parte(frete.loja, atual.vendas))} do que a loja vendeu.` : ''}`)),
    kpi('Frete total', dinheiro(frete.total), frete.total, antes?.frete.total), kpi('O cliente pagou', dinheiro(frete.cliente), frete.cliente, antes?.frete.cliente),
    kpi('Frete médio', dinheiro(frete.medio), frete.medio, antes?.frete.medio, 'custo de cada envio', true))

  const maisCaro = estados.filter((e) => e.chave && e.pedidos - e.frete.semDado >= 3).sort((a, b) => b.frete.medio - a.frete.medio)[0]
  const quemPagou = cartao('Quem pagou o frete', { lado: `Frete total ${dinheiro(frete.total)}` },
    proporcao('Quem pagou o frete', [{ rotulo: 'Cliente pagou', valor: Math.min(frete.cliente, frete.total), classe: 'do-cliente' }, { rotulo: 'Loja pagou', valor: Math.max(0, frete.loja), classe: 'da-loja' }]),
    criar('p', {}, [
      frete.loja > 0 && `De cada R$ 100,00 de frete, a loja pagou ${dinheiro(Math.round((frete.loja / frete.total) * 10_000))}.`,
      regioes[0]?.chave && regioes[0].frete.total > 0 && `${regioes[0].chave} ficou com ${margem(regioes[0].frete.total / frete.total)} do frete total.`,
      maisCaro && `O envio mais caro é para ${nomeDe(maisCaro.chave)}: ${dinheiro(maisCaro.frete.medio)} em média.`,
    ].filter(Boolean).join(' ')))

  /** Mapa em blocos. Tocar, passar o mouse ou focar um estado mostra os números dele. */
  const mapa = () => {
    const ver = Object.hasOwn(MEDIDAS, parametros.get('ver') ?? '') ? parametros.get('ver') ?? '' : ''
    const [nome, medir] = MEDIDAS[ver]
    const maior = Math.max(0, ...estados.filter((e) => e.chave).map((e) => medir(e) ?? 0))
    const texto = (valor) => (ver === 'pedidos' ? numero(valor) : numero(Math.round(valor / 100)))
    const detalhe = criar('div', { class: 'detalhe', role: 'status' })
    const blocos = Object.entries(LUGARES).map(([uf, [linha, coluna]]) => {
      const dados = estados.find((e) => e.chave === uf)
      const valor = dados ? medir(dados) : null
      // A raiz separa os estados pequenos, que ao lado de São Paulo ficariam todos iguais
      const nivel = valor > 0 ? Math.max(1, Math.ceil(Math.sqrt(valor / maior) * 5)) : 0
      const escolher = () => {
        for (const b of blocos) b.setAttribute('aria-pressed', String(b === bloco))
        detalhe.replaceChildren(criar('h3', {}, nomeDe(uf)), dados ? criar('dl', { class: 'legenda-valores' }, [
          ['Frete total', dinheiro(dados.frete.total)], ['Cliente pagou', dinheiro(dados.frete.cliente)], ['Loja pagou', daLoja(dados.frete.loja)], ['Frete médio', dinheiro(dados.frete.medio)],
          ['Pedidos', numero(dados.pedidos)], ['Vendas', dinheiro(dados.vendas)], ['Lucro', dinheiro(lucroDe(dados))],
        ].map(([rotulo, v]) => criar('div', {}, criar('dt', {}, rotulo), criar('dd', {}, v)))) : criar('p', { class: 'apagado' }, 'Nenhum pedido neste período.'))
      }
      const bloco = criar('button', {
        type: 'button', class: `estado ${dados ? `n${nivel}` : 'sem'}`, estilo: { 'grid-area': `${linha} / ${coluna}` }, 'aria-label': `${nomeDe(uf)}: ${!dados ? 'nenhum pedido' : ver === 'pedidos' ? plural(valor, 'pedido', 'pedidos') : dinheiro(valor)}`,
        onclick: escolher, onfocus: escolher, onpointerenter: escolher,
      }, criar('strong', {}, uf), dados && criar('span', {}, valor === null ? '–' : texto(valor)))
      return Object.assign(bloco, { escolher })
    })
    const primeiro = estados.filter((e) => e.chave).sort((a, b) => (medir(b) ?? 0) - (medir(a) ?? 0))[0]
    blocos.find((b) => primeiro && b.firstChild.textContent === primeiro.chave)?.escolher()
    const endereco = (chave) => { const p = new URLSearchParams(parametros); if (chave) p.set('ver', chave); else p.delete('ver'); return `#frete${String(p) && `?${p}`}` }
    return cartao('Mapa por estado', { classe: 'c7', lado: ver === 'pedidos' ? nome : `${nome}, em reais` },
      atalhos('O que o mapa mostra', Object.entries(MEDIDAS).map(([chave, [rotulo]]) => [rotulo, endereco(chave), chave === ver])),
      criar('div', { class: 'mapa', role: 'group', 'aria-label': `${nome} por estado` }, blocos), criar('p', { class: 'apagado' }, 'Quanto mais escuro, maior o valor. Toque num estado para ver tudo dele.'), detalhe)
  }

  const maiorRegiao = Math.max(1, ...regioes.map((r) => r.frete.total ?? 0))
  const porRegiao = () => cartao('Por região', { classe: 'c5', lado: 'pelo endereço de entrega' },
    criar('div', { class: 'legenda-cores' }, criar('span', { class: 'ponto-cor da-loja' }, 'Loja pagou'), criar('span', { class: 'ponto-cor do-cliente' }, 'Cliente pagou')),
    criar('ul', { class: 'barras' }, regioes.map((r) => {
      const loja = Math.max(0, r.frete.loja ?? 0)
      const largura = (valor) => ({ width: `${(valor / maiorRegiao) * 100}%` })
      return criar('li', {}, criar('div', { class: 'entre' }, criar('strong', {}, r.chave ?? 'Sem estado'), criar('strong', {}, dinheiro(r.frete.total))),
        criar('div', { class: 'trilha dividida' }, loja > 0 && criar('div', { class: 'da-loja', estilo: largura(loja) }), criar('div', { class: 'do-cliente', estilo: largura((r.frete.total ?? 0) - loja) })),
        criar('p', { class: 'apagado' }, `${plural(r.pedidos, 'pedido', 'pedidos')} · loja pagou ${daLoja(r.frete.loja)} · média de ${dinheiro(r.frete.medio)}`))
    })))

  // No celular cada linha vira um bloco, e a lista de estados aberta empurraria o resto da tela para longe
  const recolher = (titulo, conteudo) => (matchMedia('(max-width: 639px)').matches ? criar('details', {}, criar('summary', {}, titulo), conteudo) : conteudo)
  const COLUNAS = ['Região e estado', 'Pedidos', 'Vendas', 'Lucro', 'Frete total', 'Cliente pagou', 'Loja pagou', 'Frete médio', 'Loja / vendas']
  const valores = (g) => [g.pedidos, g.vendas, lucroDe(g), g.frete.total, g.frete.cliente, g.frete.loja, g.frete.medio, parte(g.frete.loja, g.vendas)]
  const celulas = (g) => { const [pedidos, vendas, lucro, total, cliente, loja, medio, peso] = valores(g); return [numero(pedidos), dinheiro(vendas), criar('span', { class: sinal(lucro) }, dinheiro(lucro)), dinheiro(total), dinheiro(cliente), daLoja(loja), dinheiro(medio), peso === null ? '–' : margem(peso)] }
  const linha = (nome, g, forte) => criar('tr', { class: forte && 'forte' }, criar('th', { scope: 'row', class: !forte && 'recuo' }, nome, g.incompletos.total > 0 && criar('span', { class: 'apagado' }, ` (${numero(g.incompletos.total)} fora do lucro)`)),
    celulas(g).map((c, i) => criar('td', { class: 'numero', 'data-rotulo': COLUNAS[i + 1] }, c)))
  const baixar = () => baixarPlanilha(`frete-${periodo.de}-a-${periodo.ate}.csv`, [
    ['Região', 'Estado', ...COLUNAS.slice(1, -1)],
    ...regioes.flatMap((r) => r.estados.map((e) => { const [pedidos, ...resto] = valores(e); return [r.chave ?? 'Sem estado', nomeDe(e.chave), String(pedidos), ...resto.slice(0, -1)] })),
    (([pedidos, ...resto]) => ['Total', '', String(pedidos), ...resto.slice(0, -1)])(valores(atual)),
  ])
  const completa = () => cartao('Todos os estados', { classe: 'c12', lado: criar('button', { class: 'btn', type: 'button', 'data-icone': 'download', onclick: baixar }, 'Baixar planilha') },
    recolher(`Ver a tabela (${plural(estados.filter((e) => e.chave).length, 'estado', 'estados')})`, tabela('Frete, vendas e lucro por região e estado', COLUNAS.map((c, i) => [c, i > 0]),
      regioes.flatMap((r) => [linha(r.chave ?? 'Sem estado', r, true), ...(r.chave ? r.estados.map((e) => linha(nomeDe(e.chave), e)) : [])]), ['Total', ...celulas(atual)])))

  const temMeses = meses.some((m) => m.frete.total > 0)
  const porMes = cartao('Mês a mês', { classe: 'c7', lado: 'últimos 12 meses' }, temMeses ? [
    criar('div', { class: 'legenda-cores' }, criar('span', { class: 'ponto-cor da-loja' }, 'Loja pagou'), criar('span', { class: 'ponto-cor do-cliente' }, 'Cliente pagou')),
    colunas({
      rotulo: 'Frete por mês. Use as setas para trocar de mês.', eixo: (v) => `R$ ${numero(Math.round(v / 100))}`,
      itens: meses.map((m) => ({ nome: nomeDoMes(m.mes).slice(0, 3), valor: m.frete.total, parte: Math.max(0, m.frete.loja ?? 0) })),
      frase: (i) => {
        const { mes, pedidos, frete: f } = meses[i]
        return [criar('strong', {}, `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`), `${dinheiro(f.total)} de frete em ${plural(pedidos, 'pedido', 'pedidos')}. Loja pagou ${daLoja(f.loja)}${f.total > 0 && f.loja > 0 ? ` (${margem(f.loja / f.total)})` : ''}${mes === hoje.slice(0, 7) ? ', mês em andamento' : ''}`]
      },
    })] : semVenda())
  const porPedido = (g) => (g.pedidos > g.incompletos.total ? Math.round(g.lucro / (g.pedidos - g.incompletos.total)) : null)
  const lado = (formatar) => [comparar.loja, comparar.cliente].map((g) => (g.pedidos ? formatar(g) : '–'))
  const comESem = () => cartao('Com e sem frete pago pela loja', { classe: 'c5' }, tabela('Pedidos com e sem frete pago pela loja', [['Por pedido'], ['Loja pagou', true], ['Cliente pagou', true]], [
    ['Pedidos', ...lado((g) => numero(g.pedidos))], ['Ticket médio', ...lado((g) => dinheiro(g.medio))], ['Frete médio', ...lado((g) => dinheiro(g.frete.medio))],
    ['Lucro médio', ...lado((g) => dinheiro(porPedido(g)))], ['Margem', ...lado((g) => margem(g.margem))],
  ]), criar('p', { class: 'apagado' }, 'O lucro já desconta o frete que a loja pagou.'))
  const maisCaros = cartao('Maiores fretes que a loja pagou', { classe: outros.length ? 'c7' : 'c12' }, maiores.length ? criar('ul', { class: 'lista' }, maiores.map((m) => criar('li', {},
    criar('a', { href: para('pedidos', { pedido: m.id, canal: '' }) }, `Pedido #${m.numero}`), criar('span', {}, criar('span', { class: 'apagado' }, `${nomeDe(m.uf)}, ${diaCurto(m.dia)} `), criar('strong', {}, dinheiro(m.loja)))))) : vazio('A loja não pagou frete neste período.'))
  const outrosCanais = outros.length > 0 && cartao('Outros canais', { classe: 'c5' }, criar('ul', { class: 'lista' }, outros.map((c) => criar('li', {}, criar('span', {}, CANAIS[c.canal]),
    criar('span', {}, criar('strong', {}, c.loja === null ? 'sem dado' : `loja pagou ${dinheiro(c.loja)}`), criar('span', { class: 'apagado' }, ` em ${c.loja === null ? '' : `${numero(c.comLoja)} de `}${plural(c.pedidos, 'pedido', 'pedidos')}`))))),
  criar('p', { class: 'apagado' }, 'A Shopee e o TikTok Shop não informam aqui o custo do envio nem o estado. Por isso, eles ficam fora dos outros números desta tela.'))

  por(area,
    cabecalho('Frete', filtroDePeriodo(parametros, ir, { canal: false, anterior: `Só no site. ${comparacao(antes)}` })),
    frete.semDado > 0 && aviso('atencao', `${plural(frete.semDado, 'pedido está', 'pedidos estão')} fora do frete por falta de dado.`, criar('a', { class: 'btn', href: para('pedidos', { situacao: 'sem_frete', canal: 'site' }) }, 'Completar')),
    atual.pedidos ? [numeros, frete.total > 0 && quemPagou] : cartao('Neste período', {}, semVenda()),
    criar('div', { class: 'grade' }, atual.pedidos > 0 && [mapa(), porRegiao()], porMes, atual.pedidos > 0 ? [comESem(), completa(), maisCaros] : null, outrosCanais))
}
