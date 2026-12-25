const GRUPOS = [
  ['campea', 'bom', 'Campeãs', 'Vendem e dão lucro'], ['rende_pouco', 'atencao', 'Rendem pouco', 'Margem abaixo de 25%'],
  ['vende_pouco', 'atencao', 'Vendem pouco', 'Boa margem, até 2 unidades'], ['parada', 'ruim', 'Paradas', 'Sem venda há 60 dias'],
]

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, cartao, aviso, vazio, status, campo, tabela, dispersao, faltaConectar, dinheiro, margem, numero, plural, sinal, TIPOS } = k
  const { pecas, totais, paradas, series } = await buscarJson(`/api/produtos?${parametros}`)
  const grupo = parametros.get('grupo') ?? ''
  // Se o filtro atual não tem peça no período, a série continua escolhida
  const escolhida = parametros.get('serie')
  const opcoes = [...new Set([...series, ...(escolhida ? [escolhida] : [])])].map((s) => [s, s])
  const mostradas = pecas.filter((p) => !grupo || p.grupo === grupo)
  const endereco = (valor) => { const p = new URLSearchParams(parametros); if (valor) p.set('grupo', valor); else p.delete('grupo'); return `#produtos${String(p) && `?${p}`}` }
  const nome = (p) => criar('a', { href: para('peca', { id: p.id }) }, p.nome)
  const linha = (p) => [criar('span', { class: sinal(p.lucro) }, dinheiro(p.lucro)), p.margem !== null && p.margem < 0.15 ? status('ruim', margem(p.margem)) : margem(p.margem), numero(p.unidades), dinheiro(p.receita)]
  const busca = criar('input', { type: 'search', 'aria-label': 'Buscar peça', placeholder: 'Buscar peça', oninput() {
    const procurado = this.value.trim().toLowerCase()
    for (const tr of area_().querySelectorAll('tbody tr')) tr.hidden = !tr.querySelector('th').textContent.toLowerCase().includes(procurado)
  } })
  const area_ = () => busca.closest('section')
  const lista = grupo === 'parada'
    ? tabela('Peças paradas', [['Peça'], ['Tipo']], paradas.pecas.map((p) => [nome(p), TIPOS[p.tipo] ?? 'sem tipo']))
    : tabela('Peças vendidas', [['Peça'], ['Tipo'], ['Lucro', true], ['Margem', true], ['Unidades', true], ['Vendas', true]],
      mostradas.map((p) => [nome(p), TIPOS[p.tipo] ?? 'sem tipo', ...linha(p)]), grupo ? null : ['Total', '', ...linha(totais)])
  const total = grupo === 'parada' ? paradas.total : mostradas.length

  por(area,
    cabecalho('Produtos', filtroDePeriodo(parametros, ir, { outros: [campo('Tipo', 'tipo', { class: 'so-controle' }, { '': 'Todos os tipos', ...TIPOS }), campo('Série', 'serie', { class: 'so-controle' }, { '': 'Todas as séries', ...Object.fromEntries(opcoes) })] })),
    criar('div', { class: 'grade atalhos-grupo' }, GRUPOS.map(([chave, tipo, titulo, texto]) => criar('a', { class: 'cartao kpi-cartao c3', href: endereco(grupo === chave ? '' : chave), 'aria-current': grupo === chave && 'true' },
      status(tipo, titulo), criar('span', { class: 'kpi' }, plural(chave === 'parada' ? paradas.total : pecas.filter((p) => p.grupo === chave).length, 'peça', 'peças')), criar('span', { class: 'apagado' }, texto)))),
    totais.incompletas > 0 && aviso('atencao', `${plural(totais.incompletas, 'unidade está', 'unidades estão')} fora do lucro, porque falta dado no pedido.${totais.semVendas ? ` Em ${totais.semVendas}, nem o valor vendido é conhecido, e fica fora das vendas.` : ''}`, criar('a', { class: 'btn', href: para('pedidos', { situacao: 'incompleto' }) }, 'Completar')),
    pecas.some((p) => p.margem !== null) && cartao('Unidades vendidas e margem', {}, dispersao({
      rotulo: 'Peças por unidades vendidas e margem',
      pontos: pecas.filter((p) => p.margem !== null).map((p) => ({ x: p.unidades, y: p.margem, href: para('peca', { id: p.id }), classe: p.margem < 0.15 && 'ruim', texto: `${p.nome}: ${numero(p.unidades)} un., margem de ${margem(p.margem)}` })),
    })),
    criar('section', { class: 'cartao' },
      criar('div', { class: 'cartao-topo' }, criar('div', {}, criar('h2', {}, GRUPOS.find((g) => g[0] === grupo)?.[2] ?? 'Peças vendidas'), criar('p', { class: 'apagado' }, `${plural(total, 'peça', 'peças')}${grupo === 'parada' && total > paradas.pecas.length ? `, mostrando ${paradas.pecas.length}` : ''}`)), criar('div', {}, busca)),
      total ? lista : vazio('Nenhuma peça neste filtro.'),
      grupo !== 'parada' && criar('p', { class: 'apagado' }, 'Frete, taxa, embalagem e imposto são divididos entre as peças do pedido.')),
    faltaConectar([['Foto, estoque e tamanho em falta', 'Entram na próxima etapa, lidos da Nuvemshop.']]),
  )
}
