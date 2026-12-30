/** Cada pendência leva direto para onde ela se resolve. */
function pendencias({ pendencias: p, tarefas, hoje, atual }, { MOTIVOS, para, plural, margem, diaCurto, nomeDoMes }) {
  const pedidos = (situacao, desde) => para('pedidos', { situacao, de: desde, ate: hoje, canal: '' })
  const paradas = tarefas.filter((t) => t.situacao === 'atrasada' && (t.ultimaOk || t.erro))
  return [
    ...paradas.map((t) => ['ruim', 'Parou', `${t.nome}: sem leitura há mais de um dia`, 'Ver conexões', para('ajustes', { aba: 'conexoes' })]),
    p.enviar.total && ['atencao', 'Para enviar', `${plural(p.enviar.total, 'pedido pago', 'pedidos pagos')} ainda sem envio. O mais antigo é de ${diaCurto(p.enviar.desde)}`, 'Ver pedidos', pedidos('pago', p.enviar.desde)],
    ...p.motivos.map(({ motivo, total, desde }) => {
      const frase = `${plural(total, 'pedido', 'pedidos')} sem ${MOTIVOS[motivo]}`
      if (motivo === 'frete') return ['atencao', 'Falta dado', frase, 'Completar', pedidos('sem_frete', desde)]
      if (['frete_cliente', 'estorno'].includes(motivo)) return ['atencao', 'Falta dado', frase, 'Ver pedidos', pedidos('incompleto', desde)]
      return ['atencao', 'Falta dado', frase, 'Cadastrar', para('ajustes', { aba: motivo === 'tipo' ? 'pecas' : '' })]
    }),
    atual.faltaGasto && ['atencao', 'Falta dado', `Sem os gastos fixos de ${nomeDoMes(atual.faltaGasto)}, não dá para mostrar o lucro final`, 'Cadastrar', para('gastos', { mes: atual.faltaGasto })],
    ...p.margemBaixa.slice(0, 3).map((peca) => ['atencao', 'Margem baixa', `${peca.nome} vende com margem de ${margem(peca.margem)}`, 'Rever preço', para('peca', { id: peca.id })]),
  ].filter(Boolean)
}

/** O que está vendido e ainda não chegou no cliente. Não depende do período da tela. */
function previsao({ enviar, caminho, total, semInformacao }, { criar, cartao, tabela, vazio, dinheiro, numero, plural, sinal }) {
  const linha = (nome, g) => [nome, numero(g.pedidos), dinheiro(g.vendas), g.pedidos ? criar('strong', { class: sinal(g.lucro) }, dinheiro(g.lucro)) : dinheiro(0)]
  const notas = [
    'Estes pedidos já estão nas vendas do dia em que foram pagos. O líquido desconta peças, taxas, embalagem, frete e imposto, mas não anúncios nem gastos fixos.',
    total.incompletos > 0 && `${plural(total.incompletos, 'pedido está', 'pedidos estão')} fora do líquido, por falta de dado.`,
    total.semVendas > 0 && `${plural(total.semVendas, 'pedido também está', 'pedidos também estão')} fora do faturamento, porque falta o frete pago pelo cliente ou o valor do estorno.`,
    'Enviado há mais de 30 dias conta como entregue.',
    semInformacao > 0 && `${plural(semInformacao, 'pedido enviado ficou', 'pedidos enviados ficaram')} de fora, porque o painel ainda não sabe se chegou.`,
  ].filter(Boolean)
  return cartao('Previsão: pedidos que ainda não chegaram', { lado: 'todas as datas' },
    total.pedidos ? tabela('Previsão', [['Situação'], ['Pedidos', true], ['Faturamento', true], ['Líquido', true]],
      [linha('Falta enviar', enviar), linha('A caminho do cliente', caminho)], linha('Total previsto', total)) : vazio(semInformacao ? 'Nenhum pedido para somar ainda.' : 'Nenhum pedido pago esperando envio ou entrega.'),
    criar('p', { class: 'apagado' }, notas.join(' ')))
}

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, comparacao, cartao, vazio, status, variacao, barras, proporcao, partesDaConta, diasDosGastos, avisoDeFechado, data, lucroDe, linhas, dinheiro, margem, numero, plural, diaCurto, sinal, freteDaLoja, CANAIS, REDES } = k
  const r = await buscarJson(`/api/resumo?${parametros}`)
  const { atual, antes } = r
  // Com os gastos cadastrados, o destaque é o que sobrou de verdade
  const final = atual.lucroFinal !== null
  const lucro = final ? atual.lucroFinal : lucroDe(atual)
  const lucroAntes = antes && (final ? antes.lucroFinal : lucroDe(antes))
  const margemAtual = final ? atual.margemFinal : atual.margem
  const { gastos, incompletos } = atual
  const notas = [
    atual.fechamento && `Mês fechado em ${data(atual.fechamento.em)}.`,
    final && `${dinheiro(lucroDe(atual))} dos pedidos, menos ${dinheiro(gastos.totalAnuncios)} de anúncios e ${dinheiro(gastos.totalFixos)} de gastos fixos${diasDosGastos(gastos) ? ` (${diasDosGastos(gastos)})` : ''}.`,
    incompletos.total > 0 && `${plural(incompletos.total, 'pedido está', 'pedidos estão')} fora do lucro por falta de dado.`,
    atual.faltaGasto && 'Anúncios e gastos fixos ainda não entram.',
    parametros.get('canal') && 'Anúncios e gastos fixos são da loja inteira e não entram no filtro de canal.',
  ].filter(Boolean)
  const afazeres = pendencias(r, k)
  const kpi = (nome, valor, agora, passado, formatar, tela) => criar('section', { class: 'cartao kpi-cartao' },
    criar('div', { class: 'cartao-topo' }, criar('h2', {}, nome), criar('a', { href: para(tela), 'aria-label': `Ver ${nome.toLowerCase()}` }, 'Ver')),
    criar('p', { class: 'kpi' }, valor), variacao(agora, passado),
    antes && criar('p', { class: 'apagado' }, `antes: ${formatar(passado)}`))
  const { conta } = atual
  const sobraDoFrete = Math.max(0, -freteDaLoja(conta))
  por(area,
    cabecalho('Visão geral', filtroDePeriodo(parametros, ir, { anterior: comparacao(antes) })),
    avisoDeFechado(atual, para('fechar', { mes: r.periodo.ate.slice(0, 7) })),
    criar('div', { class: 'numeros' },
      criar('section', { class: 'cartao kpi-cartao' },
        criar('div', { class: 'cartao-topo' }, criar('h2', {}, final ? 'Lucro final' : 'Lucro dos pedidos'), criar('a', { href: para('financeiro') }, 'Ver a conta')),
        criar('div', { class: 'linha-valor' }, criar('p', { class: `destaque ${sinal(lucro) ?? ''}` }, dinheiro(lucro)), margemAtual !== null && criar('span', { class: 'apagado' }, `margem de ${margem(margemAtual)}`)),
        criar('div', { class: 'linha-valor' }, variacao(lucro, lucroAntes), lucroAntes !== null && criar('span', { class: 'apagado' }, `antes: ${dinheiro(lucroAntes)}`)),
        notas.length > 0 && criar('p', { class: 'apagado' }, notas.join(' '))),
      kpi('Vendas', dinheiro(atual.vendas), atual.vendas, antes?.vendas, dinheiro, 'vendas'),
      kpi('Pedidos', numero(atual.pedidos), atual.pedidos, antes?.pedidos, numero, 'pedidos'),
      kpi('Ticket médio', dinheiro(atual.medio), atual.medio, antes?.medio, dinheiro, 'vendas')),
    previsao(r.previsao, k),
    lucro !== null && atual.pedidos > 0 && cartao('Para onde foi cada venda', { lado: [`Entrou ${dinheiro(conta.pecas + sobraDoFrete)}${sobraDoFrete ? `, com ${dinheiro(sobraDoFrete)} que sobrou do frete` : ''}. `, criar('a', { href: para('frete') }, 'Ver frete')] },
      proporcao('Para onde foi', partesDaConta(conta, lucro, atual.taxasEstimadas, final && gastos)),
      incompletos.total > 0 && criar('p', { class: 'apagado' }, `Menor que as vendas: ${plural(incompletos.total, 'pedido ficou', 'pedidos ficaram')} fora deste quadro por falta de dado, somando ${dinheiro(atual.vendas - atual.receitaCompleta)}. `,
        criar('a', { href: para('pedidos', { situacao: 'incompleto' }) }, 'Ver pedidos'))),
    criar('div', { class: 'grade' },
      cartao('O que fazer agora', { classe: 'c5', lado: afazeres.length ? plural(afazeres.length, 'pendência', 'pendências') : '' }, afazeres.length
        ? criar('ul', { class: 'lista pendencias' }, afazeres.map(([tipo, nome, frase, botao, href], i) => criar('li', {}, criar('div', {}, status(tipo, nome), criar('p', {}, frase)), criar('a', { class: `btn ${i ? '' : 'principal'}`, href }, botao))))
        : criar('div', {}, status('bom', 'Tudo em dia'))),
      cartao('Vendas por dia', { classe: 'c7' }, atual.pedidos || antes ? [
        criar('div', { class: 'legenda' }, criar('span', {}, 'Este período'), antes && criar('span', { class: 'anterior' }, 'Período anterior'), r.dias.some((d) => d.posts) && criar('span', { class: 'post' }, 'Dia com post')),
        linhas({
          rotulo: `Vendas por dia. Use as setas para trocar de dia.`, dias: r.dias.map((d) => diaCurto(d.dia)), eixo: (v) => `R$ ${numero(Math.round(v / 100))}`,
          series: [{ valores: r.dias.map((d) => d.vendas), classe: 'atual' }, ...(antes ? [{ valores: antes.dias.map((d) => d.vendas), classe: 'anterior' }] : [])],
          marcas: r.dias.flatMap((d, i) => (d.posts ? [i] : [])),
          frase: (i) => [criar('strong', {}, diaCurto(r.dias[i].dia)), [`${dinheiro(r.dias[i].vendas)}, ${plural(r.dias[i].pedidos, 'pedido', 'pedidos')}`, r.dias[i].posts && plural(r.dias[i].posts, 'post', 'posts'), antes?.dias[i] && `em ${diaCurto(antes.dias[i].dia)}: ${dinheiro(antes.dias[i].vendas)}`].filter(Boolean).join(', ')],
        })] : vazio('Nenhuma venda neste período.')),
      cartao('Por canal', { classe: 'c4', lado: plural(r.canais.reduce((total, c) => total + c.pedidos, 0), 'pedido', 'pedidos') }, r.canais.length ? barras(r.canais.map((c) => [CANAIS[c.canal], `${dinheiro(c.vendas)} · ${plural(c.pedidos, 'pedido', 'pedidos')}`, c.vendas])) : vazio('Nenhuma venda neste período.')),
      cartao('Peças que mais deram lucro', { classe: 'c4', lado: criar('a', { href: para('produtos') }, 'Ver peças') }, r.melhores.length
        ? criar('ul', { class: 'lista' }, r.melhores.map((p) => criar('li', {}, criar('a', { href: para('peca', { id: p.id }) }, p.nome), criar('span', {}, criar('span', { class: 'apagado' }, `${numero(p.unidades)} un. `), criar('strong', { class: sinal(p.lucro) }, dinheiro(p.lucro))))))
        : vazio('Aparece quando houver pedido com a conta completa.')),
      cartao('Conteúdo', { classe: 'c4', lado: criar('a', { href: para('conteudo') }, 'Ver posts') },
        barras(r.redes.map((c) => [REDES[c.rede], !c.lida ? 'nenhum post lido' : !c.posts ? 'nenhum post' : `${c.views === null ? 'views sem dado' : `${numero(c.views)} views`} · ${plural(c.posts, 'post', 'posts')}`, c.views, c.rede])),
        criar('p', { class: 'apagado' }, 'Posts publicados neste período, com as views até hoje.'))),
  )
}
