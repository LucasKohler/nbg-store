export async function montar(area, { criar, buscarJson, dinheiro, margem, numero, sinal, tabela, filtros, camposDePeriodo, campo, parametros, ir, TIPOS, CANAIS }) {
  const { pecas, totais, series } = await buscarJson(`/api/produtos?${parametros}`)
  const linha = (nome, p) => [nome, criar('span', { class: sinal(p.lucro) }, dinheiro(p.lucro)), margem(p.margem), numero(p.unidades), dinheiro(p.receita)]
  // Se o filtro atual não tem peça no período, a série continua escolhida
  const escolhida = parametros.get('serie')
  const opcoes = [...new Set([...series, ...(escolhida ? [escolhida] : [])])].map((s) => [s, s])
  area.append(
    criar('h1', {}, 'Produtos'),
    filtros(parametros, [...camposDePeriodo(), campo('Tipo', 'tipo', {}, { '': 'Todos', ...TIPOS }),
      campo('Série', 'serie', {}, { '': 'Todas', ...Object.fromEntries(opcoes) }), campo('Canal', 'canal', {}, { '': 'Todos', ...CANAIS })], ir),
    criar('p', { class: 'apagado' }, 'Sem datas, mostra o mês atual. Frete, taxa, embalagem e imposto são divididos entre as peças do pedido.'),
    pecas.length ? tabela('Peças vendidas', [['Peça'], ['Lucro', true], ['Margem', true], ['Unidades', true], ['Vendas', true]],
      pecas.map((p) => linha(p.nome, p)), linha('Total', totais))
      : criar('p', { class: 'aviso' }, 'Nenhuma peça vendida neste filtro.'),
    totais.incompletas > 0 ? criar('p', { class: 'aviso' }, `${totais.incompletas} unidade${totais.incompletas > 1 ? 's estão' : ' está'} fora do lucro, porque falta dado no pedido.${totais.semVendas ? ` Em ${totais.semVendas}, nem o valor vendido é conhecido, e fica fora das vendas.` : ''}`) : '',
  )
}
