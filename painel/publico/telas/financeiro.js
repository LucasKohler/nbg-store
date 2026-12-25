const LINHAS = [
  ['Peças vendidas', 'pecas'], ['Frete pago pelo cliente', 'freteCliente'], ['Estornos', 'estorno', true], ['Taxas de pagamento e canais', 'taxas', true],
  ['Custo das peças', 'custo', true], ['Embalagem', 'embalagem', true], ['Frete pago pela loja', 'freteLoja', true], ['Imposto', 'imposto', true],
]

/** Planilha com ponto e vírgula e vírgula decimal, como o Excel em português abre. */
export function planilha(linhas) {
  return `\uFEFF${linhas.map((l) => l.map((c) => (typeof c === 'number' ? (c / 100).toFixed(2).replace('.', ',') : c ?? '')).join(';')).join('\r\n')}`
}

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, cartao, aviso, vazio, etiqueta, variacao, colunas, faltaConectar, lucroDe, dinheiro, margem, plural, numero, nomeDoMes, nomeDoPeriodo, sinal, REGRAS } = k
  const { atual, antes, periodo, meses, formas, hoje } = await buscarJson(`/api/resumo?${parametros}`)
  const [lucro, lucroAntes] = [lucroDe(atual), antes ? lucroDe(antes) : null]
  // Sem nenhum pedido completo, a conta não existe: na tela e na planilha
  const valor = (p, chave) => (p && lucroDe(p) !== null ? p.conta[chave] : null)
  const base = atual.conta.pecas
  const parte = (v) => (base && v !== null ? margem(Math.abs(v) / base) : '')
  const estimado = { taxas: atual.taxasEstimadas > 0 && 'parte estimada', imposto: 'estimado' }
  const linhas = LINHAS.filter(([, chave]) => chave !== 'estorno' || atual.conta.estorno || antes?.conta.estorno)
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([planilha([
      ['Linha', nomeDoPeriodo(periodo), antes ? nomeDoPeriodo(antes) : 'Período anterior'],
      ...linhas.map(([nome, chave]) => [nome, valor(atual, chave), valor(antes, chave)]), ['Lucro dos pedidos', lucro, lucroAntes],
      ['Pedidos fora da conta', String(atual.incompletos.total), antes && String(antes.incompletos.total)],
    ])], { type: 'text/csv;charset=utf-8' }))
    criar('a', { href: url, download: `demonstrativo-${periodo.de}-a-${periodo.ate}.csv` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const celulas = (nome, agora, passado, custo, nota) => [
    ['th', { scope: 'row' }, nome, nota && etiqueta(nota)],
    ['td', { class: `numero ${sinal(agora) && nome === 'Lucro dos pedidos' ? 'negativo' : ''}`, 'data-rotulo': 'Este período' }, dinheiro(agora)],
    antes && ['td', { class: 'numero apagado', 'data-rotulo': 'Antes' }, dinheiro(passado)],
    antes && ['td', { class: 'numero', 'data-rotulo': 'Variação' }, variacao(custo && agora !== null ? Math.abs(agora) : agora, custo && passado !== null ? Math.abs(passado) : passado, { custo, cor: !custo }) ?? '–'],
    ['td', { class: 'numero apagado', 'data-rotulo': '% das vendas' }, parte(agora) || '–'],
  ].filter(Boolean).map(([tag, atributos, ...filhos]) => criar(tag, atributos, ...filhos))
  const [pix, pior] = [formas.find((f) => f.regra === 'pix' && f.taxa), formas.filter((f) => f.regra !== 'pix' && f.taxa).sort((a, b) => b.taxa - a.taxa)[0]]
  const incompletos = atual.incompletos.total

  por(area,
    cabecalho('Financeiro', filtroDePeriodo(parametros, ir)),
    incompletos > 0 && aviso('atencao', `${plural(incompletos, 'pedido está', 'pedidos estão')} fora desta conta por falta de dado.`, criar('a', { class: 'btn', href: para('pedidos', { situacao: 'incompleto' }) }, 'Completar')),
    criar('section', { class: 'cartao' },
      criar('div', { class: 'cartao-topo' }, criar('div', {}, criar('h2', {}, 'Demonstrativo'), criar('p', { class: 'apagado' }, `${nomeDoPeriodo(periodo)}${antes ? `, comparado com ${nomeDoPeriodo(antes)}` : ', sem período anterior para comparar'}`)),
        criar('button', { class: 'btn', type: 'button', 'data-icone': 'download', onclick: baixar, disabled: !atual.pedidos }, 'Baixar planilha')),
      atual.pedidos ? criar('div', { class: 'rolagem', role: 'region', 'aria-label': 'Demonstrativo', tabindex: 0 }, criar('table', { class: 'vira-cartao demonstrativo' },
        criar('thead', {}, criar('tr', {}, ['Linha', 'Este período', antes && 'Antes', antes && 'Variação', '% das vendas'].filter(Boolean).map((t, i) => criar('th', { scope: 'col', class: i && 'numero' }, t)))),
        criar('tbody', {}, linhas.map(([nome, chave, custo]) => criar('tr', {}, celulas(nome, valor(atual, chave), valor(antes, chave), custo, estimado[chave])))),
        criar('tfoot', {}, criar('tr', {}, celulas('Lucro dos pedidos', lucro, lucroAntes)))))
        : vazio('Nenhuma venda neste período.')),
    criar('div', { class: 'grade' },
      cartao('Lucro por mês', { classe: 'c7', lado: 'últimos 6 meses' }, meses.some((m) => m.lucro !== null) ? colunas({
        rotulo: 'Lucro por mês. Use as setas para trocar de mês.', eixo: (v) => `R$ ${numero(Math.round(v / 100))}`,
        itens: meses.map((m) => ({ nome: nomeDoMes(m.mes).slice(0, 3), valor: m.lucro, incompleta: m.mes === hoje.slice(0, 7) || m.incompletos > 0 })),
        frase: (i) => {
          const m = meses[i]
          return [criar('strong', {}, nomeDoMes(m.mes)), `${dinheiro(m.lucro)}, ${plural(m.pedidos, 'pedido', 'pedidos')}${m.incompletos ? `, ${numero(m.incompletos)} fora da conta` : ''}${m.mes === hoje.slice(0, 7) ? ', mês em andamento' : ''}`]
        },
      }) : vazio('Nenhum mês com a conta completa.')),
      cartao('Taxa por forma de pagamento', { classe: 'c5', lado: 'só no site' }, formas.length ? [
        criar('ul', { class: 'lista' }, formas.map((f) => criar('li', {}, criar('span', {}, REGRAS[f.regra], f.estimada && etiqueta('parte estimada')), criar('span', {}, criar('strong', {}, margem(f.taxa)), criar('span', { class: 'apagado' }, ` · ${plural(f.pedidos, 'pedido', 'pedidos')}`))))),
        pix && pior && pior.taxa / pix.taxa >= 2 && aviso('atencao', `${REGRAS[pior.regra]} custa ${numero(Math.round(pior.taxa / pix.taxa))} vezes o Pix.`),
        criar('p', { class: 'apagado' }, 'Parte do valor pago pelo cliente, com o frete, que ficou na taxa.'),
      ] : vazio('Nenhuma venda do site neste período.'))),
    faltaConectar([['Gastos fixos e anúncios', 'Entram na próxima etapa, com um lugar para digitar os valores do mês.'], ['A receber', 'A Nuvemshop, a Shopee e o TikTok Shop ainda não informam aqui a data de cada repasse.']]),
  )
}
