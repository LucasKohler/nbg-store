import { criar } from '../base.js'

const LINHAS = [
  ['Peças vendidas', 'pecas'], ['Estornos', 'estorno', true], ['Taxas de pagamento e canais', 'taxas', true],
  ['Custo das peças', 'custo', true], ['Embalagem', 'embalagem', true], ['Frete pago pela loja', 'frete', true], ['Imposto', 'imposto', true],
]

/** Planilha com ponto e vírgula e vírgula decimal, como o Excel em português abre. */
export function planilha(linhas) {
  return `\uFEFF${linhas.map((l) => l.map((c) => (typeof c === 'number' ? (c / 100).toFixed(2).replace('.', ',') : c ?? '')).join(';')).join('\r\n')}`
}

export function baixarPlanilha(arquivo, linhas) {
  const url = URL.createObjectURL(new Blob([planilha(linhas)], { type: 'text/csv;charset=utf-8' }))
  criar('a', { href: url, download: arquivo }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function montar(area, k) {
  const { por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, cartao, aviso, vazio, etiqueta, variacao, colunas, faltaConectar, lucroDe, diasDosGastos, avisoDeFechado, status, data, dinheiro, margem, plural, numero, nomeDoMes, nomeDoPeriodo, sinal, freteDaLoja, proporcao, REGRAS } = k
  const { atual, antes, periodo, meses, formas, hoje } = await buscarJson(`/api/resumo?${parametros}`)
  const [lucro, lucroAntes] = [lucroDe(atual), antes ? lucroDe(antes) : null]
  // Sem nenhum pedido completo, a conta não existe: na tela e na planilha
  const valor = (p, chave) => (!p || lucroDe(p) === null ? null : chave === 'frete' ? -freteDaLoja(p.conta) || 0 : p.conta[chave])
  const base = atual.conta.pecas
  const temFinal = atual.lucroFinal !== null
  // Gasto é da loja inteira: só aparece quando dá para chegar ao lucro final
  const foraDosPedidos = temFinal ? [
    ['Anúncios', -atual.gastos.totalAnuncios || 0, antes?.gastos ? -antes.gastos.totalAnuncios || 0 : null, !atual.gastos.anuncios.length && 'nenhum lançado'],
    ['Gastos fixos', -atual.gastos.totalFixos || 0, antes?.gastos ? -antes.gastos.totalFixos || 0 : null, diasDosGastos(atual.gastos)],
  ] : []
  const estimado = { taxas: atual.taxasEstimadas > 0 && 'parte estimada', imposto: 'estimado' }
  const linhas = LINHAS.filter(([, chave]) => chave !== 'estorno' || atual.conta.estorno || antes?.conta.estorno)
  const baixar = () => baixarPlanilha(`demonstrativo-${periodo.de}-a-${periodo.ate}.csv`, [
    ['Linha', nomeDoPeriodo(periodo), antes ? nomeDoPeriodo(antes) : 'Período anterior'],
    ...linhas.map(([nome, chave]) => [nome, valor(atual, chave), valor(antes, chave)]), ['Lucro dos pedidos', lucro, lucroAntes],
    ...foraDosPedidos.map(([nome, agora, passado]) => [nome, agora, passado]), ...(temFinal ? [['Lucro final', atual.lucroFinal, antes?.lucroFinal]] : []),
    ['Pedidos fora da conta', String(atual.incompletos.total), antes && String(antes.incompletos.total)],
  ])
  // Custo aparece negativo, mas a parte das vendas e a variação falam do tamanho dele. Lucro mantém o sinal
  const celulas = (nome, agora, passado, custo, nota) => [
    ['th', { scope: 'row' }, nome, nota && etiqueta(nota)],
    ['td', { class: `numero ${!custo && sinal(agora) ? 'negativo' : ''}`, 'data-rotulo': 'Este período' }, dinheiro(agora)],
    antes && ['td', { class: 'numero apagado', 'data-rotulo': 'Antes' }, dinheiro(passado)],
    antes && ['td', { class: 'numero', 'data-rotulo': 'Variação' }, variacao(custo && agora !== null ? Math.abs(agora) : agora, custo && passado !== null ? Math.abs(passado) : passado, { custo, cor: !custo }) ?? '–'],
    ['td', { class: 'numero apagado', 'data-rotulo': '% das vendas' }, base && agora !== null ? margem((custo ? Math.abs(agora) : agora) / base) : '–'],
  ].filter(Boolean).map(([tag, atributos, ...filhos]) => criar(tag, atributos, ...filhos))
  const [pix, pior] = [formas.find((f) => f.regra === 'pix' && f.taxa), formas.filter((f) => f.regra !== 'pix' && f.taxa).sort((a, b) => b.taxa - a.taxa)[0]]
  const incompletos = atual.incompletos.total
  const paraGastos = para('gastos', { mes: atual.faltaGasto ?? periodo.ate.slice(0, 7) })
  const paraFechar = para('fechar', { mes: periodo.ate.slice(0, 7) })
  // Um gráfico só mostra um tipo de lucro: mês sem gasto fica sem valor, e não com o lucro dos pedidos
  const campoDoMes = meses.some((m) => m.lucroFinal !== null) ? 'lucroFinal' : 'lucro'
  const tituloDoMes = campoDoMes === 'lucroFinal' ? 'Lucro final por mês' : 'Lucro dos pedidos por mês'

  por(area,
    cabecalho('Financeiro', filtroDePeriodo(parametros, ir)),
    incompletos > 0 && aviso('atencao', `${plural(incompletos, 'pedido está', 'pedidos estão')} fora desta conta por falta de dado.`, criar('a', { class: 'btn', href: para('pedidos', { situacao: 'incompleto' }) }, 'Completar')),
    atual.faltaGasto && aviso('atencao', `Cadastre os gastos fixos de ${nomeDoMes(atual.faltaGasto)} para ver o lucro final da loja.`, criar('a', { class: 'btn', href: paraGastos }, 'Cadastrar gastos')),
    parametros.get('canal') && criar('p', { class: 'apagado' }, 'Anúncios e gastos fixos são da loja inteira. Para ver o lucro final, escolha todos os canais.'),
    avisoDeFechado(atual, paraFechar),
    criar('section', { class: 'cartao' },
      criar('div', { class: 'cartao-topo' }, criar('div', {}, criar('h2', {}, 'Demonstrativo'), criar('p', { class: 'apagado' }, `${nomeDoPeriodo(periodo)}${antes ? `, comparado com ${nomeDoPeriodo(antes)}` : ', sem período anterior para comparar'}`), atual.fechamento && status('bom', `Fechado em ${data(atual.fechamento.em)}`)),
        criar('div', { class: 'filtros' }, criar('a', { class: 'btn', href: paraGastos }, 'Gastos e anúncios'), criar('a', { class: 'btn', href: paraFechar }, atual.fechamento ? 'Ver fechamento' : 'Fechar mês'), criar('button', { class: 'btn', type: 'button', 'data-icone': 'download', onclick: baixar, disabled: !atual.pedidos && !temFinal }, 'Baixar planilha'))),
      atual.pedidos || temFinal ? criar('div', { class: 'rolagem', role: 'region', 'aria-label': 'Demonstrativo', tabindex: 0 }, criar('table', { class: 'vira-cartao demonstrativo' },
        criar('thead', {}, criar('tr', {}, ['Linha', 'Este período', antes && 'Antes', antes && 'Variação', '% das vendas'].filter(Boolean).map((t, i) => criar('th', { scope: 'col', class: i && 'numero' }, t)))),
        criar('tbody', {}, linhas.map(([nome, chave, custo]) => criar('tr', {}, celulas(nome, valor(atual, chave), valor(antes, chave), custo, estimado[chave]))),
          temFinal && [criar('tr', { class: 'forte' }, celulas('Lucro dos pedidos', lucro, lucroAntes)), foraDosPedidos.map(([nome, agora, passado, nota]) => criar('tr', {}, celulas(nome, agora, passado, true, nota)))]),
        criar('tfoot', {}, criar('tr', {}, temFinal ? celulas('Lucro final', atual.lucroFinal, antes?.lucroFinal ?? null) : celulas('Lucro dos pedidos', lucro, lucroAntes)))))
        : vazio('Nenhuma venda neste período.')),
    lucro !== null && atual.conta.freteLoja < 0 && cartao('Frete total e frete que a loja pagou', { lado: criar('a', { href: para('frete') }, 'Ver por região e estado') },
      proporcao('Frete', [{ rotulo: 'Frete total', valor: -atual.conta.freteLoja, soNaLegenda: true }, { rotulo: 'Cliente pagou', valor: Math.min(atual.conta.freteCliente, -atual.conta.freteLoja), classe: 'do-cliente' }, { rotulo: 'Loja pagou', valor: Math.max(0, freteDaLoja(atual.conta)), classe: 'da-loja' }]),
      criar('p', { class: 'apagado' }, 'O que o cliente pagou de frete entra e sai. Por isso, só a parte da loja aparece no demonstrativo.' + (atual.incompletos.total > 0 ? ' Os pedidos fora desta conta também ficam fora daqui, e a tela Frete conta todos os do site.' : ''))),
    criar('div', { class: 'grade' },
      cartao(tituloDoMes, { classe: 'c7', lado: 'últimos 6 meses' }, meses.some((m) => m.lucro !== null) ? colunas({
        rotulo: `${tituloDoMes}. Use as setas para trocar de mês.`, eixo: (v) => `R$ ${numero(Math.round(v / 100))}`,
        itens: meses.map((m) => ({ nome: nomeDoMes(m.mes).slice(0, 3), valor: m[campoDoMes], incompleta: m.mes === hoje.slice(0, 7) || m.incompletos > 0 })),
        frase: (i) => {
          const m = meses[i]
          return [criar('strong', {}, nomeDoMes(m.mes)), `${m.faltaGasto && campoDoMes === 'lucroFinal' ? 'sem gastos cadastrados' : dinheiro(m[campoDoMes])}, ${plural(m.pedidos, 'pedido', 'pedidos')}${m.incompletos ? `, ${numero(m.incompletos)} fora da conta` : ''}${m.mes === hoje.slice(0, 7) ? ', mês em andamento' : m.fechado ? ', mês fechado' : ''}`]
        },
      }) : vazio('Nenhum mês com a conta completa.')),
      cartao('Taxa por forma de pagamento', { classe: 'c5', lado: 'só no site' }, formas.length ? [
        criar('ul', { class: 'lista' }, formas.map((f) => criar('li', {}, criar('span', {}, REGRAS[f.regra], f.estimada && etiqueta('parte estimada')), criar('span', {}, criar('strong', {}, margem(f.taxa)), criar('span', { class: 'apagado' }, ` · ${plural(f.pedidos, 'pedido', 'pedidos')}`))))),
        pix && pior && pior.taxa / pix.taxa >= 2 && aviso('atencao', `${REGRAS[pior.regra]} custa ${numero(Math.round(pior.taxa / pix.taxa))} vezes o Pix.`),
        criar('p', { class: 'apagado' }, 'Parte do valor pago pelo cliente, com o frete, que ficou na taxa.'),
      ] : vazio('Nenhuma venda do site neste período.'))),
    faltaConectar([['A receber', 'A Nuvemshop, a Shopee e o TikTok Shop ainda não informam aqui a data de cada repasse.']]),
  )
}
