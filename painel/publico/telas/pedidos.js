const ATALHOS = [['Todos', 'todos', ''], ['Para enviar', 'pago', 'pago'], ['Sem frete', 'sem_frete', 'sem_frete'], ['Falta dado', 'incompleto', 'incompleto'], ['Devolvidos', 'devolvido', 'devolvido'], ['Cancelados', 'cancelado', 'cancelado']]

export async function montar(area, k) {
  const { criar, por, parametros, buscarJson } = k
  const aberto = parametros.get('pedido')
  const endereco = (mudar) => {
    const p = new URLSearchParams(parametros)
    for (const [chave, valor] of Object.entries(mudar)) if (valor) p.set(chave, valor); else p.delete(chave)
    return `#pedidos${String(p) && `?${p}`}`
  }
  const [lista, pedido] = await Promise.all([buscarJson(`/api/pedidos?${parametros}`), aberto && buscarJson(`/api/pedidos/${encodeURIComponent(aberto)}`)])
  const partes = listar(lista, aberto, endereco, k)
  if (!pedido) por(area, ...partes)
  else por(area, criar('div', { class: 'com-gaveta' }, gaveta(pedido, lista.pedidos, endereco, k), criar('div', { class: 'conteudo' }, partes)))
}

/** Grava o frete e oferece desfazer com o valor que estava antes. */
async function gravarFrete({ id, numero, antes }, texto, { buscarJson, lerDecimal, avisar }) {
  const enviar = (freteLoja) => buscarJson(`/api/ajustes/pedidos/${encodeURIComponent(id)}`, { freteLoja })
  await enviar(lerDecimal(texto) ?? '')
  avisar(`Frete do pedido #${numero} gravado.`, () => enviar(antes))
}

function listar({ pedidos, contagem, proxima }, aberto, endereco, k) {
  const { criar, parametros, ir, recarregar, cabecalho, filtroDePeriodo, atalhos, cartao, vazio, status, tabela, campo, formulario, dinheiro, plural, diaCurto, sinal, MOTIVOS, SITUACOES, CANAIS, REGRAS } = k
  const situacao = parametros.get('situacao') ?? ''
  // Com o pedido aberto, o frete se digita nele
  const digitar = situacao === 'sem_frete' && !aberto
  const pagina = Number(parametros.get('pagina') ?? 1)
  const forma = (p) => (p.forma === 'credit_card' ? REGRAS[`cartao_${p.parcelas ?? 1}x`] : { pix: 'Pix', boleto: 'Boleto', debit_card: 'Débito' }[p.forma] ?? '–')
  const lucro = (p) => {
    if (p.lucro !== null) return criar('strong', { class: sinal(p.lucro) }, dinheiro(p.lucro))
    return p.pendencias.length ? status('atencao', `falta ${p.pendencias.map((m) => MOTIVOS[m]).join(', ')}`) : criar('span', { class: 'apagado' }, 'refazendo a conta')
  }
  const frete = (p) => {
    const form = formulario([campo(`Frete do pedido ${p.numero} (R$)`, 'freteLoja', { class: 'so-controle', inputmode: 'decimal', placeholder: 'R$ 0,00' })], 'Gravar',
      ({ freteLoja }) => gravarFrete({ id: p.id, numero: p.numero, antes: null }, freteLoja, k),
      async () => { await recarregar(); document.querySelector('.linha-frete input')?.focus() }, true)
    form.classList.add('linha-frete')
    return form
  }
  const tela = tabela('Pedidos', [['Pedido'], ['Pago em'], ['Canal'], ['Peças'], ['Pagamento'], ['Vendas', true], ['Lucro', true], digitar ? ['Frete pago', true] : ['Situação']], pedidos.map((p) => [
    criar('a', { href: endereco({ pedido: p.id }), 'aria-current': p.id === aberto && 'true' }, `#${p.numero}`), diaCurto(p.pagoEm), CANAIS[p.canal],
    criar('span', {}, p.itens.map((i) => `${i.quantidade > 1 ? `${i.quantidade}x ` : ''}${i.nome}${i.variacao ? ` (${i.variacao})` : ''}`).join(', ')),
    forma(p), dinheiro(p.vendas), lucro(p), digitar ? frete(p) : SITUACOES[p.situacao] ?? p.situacao,
  ]))
  tela.querySelector('tbody a[aria-current]')?.closest('tr').classList.add('aberta')
  const irPara = (n) => { const novos = new URLSearchParams(parametros); novos.set('pagina', n); ir(novos) }
  return [
    cabecalho('Pedidos', filtroDePeriodo(parametros, ir)),
    atalhos('Situação', ATALHOS.map(([nome, chave, valor]) => [nome, endereco({ situacao: valor, pagina: '', pedido: '' }), situacao === valor, contagem[chave]])),
    cartao(ATALHOS.find((a) => a[2] === situacao)?.[0] ?? 'Pedidos', { lado: digitar && pedidos.length ? 'digite o frete na linha e aperte Enter' : '' },
      pedidos.length ? tela : vazio(situacao === 'sem_frete' ? 'Nenhum pedido sem frete neste período.' : 'Nenhum pedido pago neste filtro.'),
      (pagina > 1 || proxima) && criar('div', { class: 'atalhos' },
        pagina > 1 && criar('button', { class: 'btn', type: 'button', onclick: () => irPara(pagina - 1) }, 'Página anterior'),
        proxima && criar('button', { class: 'btn', type: 'button', onclick: () => irPara(proxima) }, 'Próxima página'))),
  ]
}

function gaveta(p, lista, endereco, k) {
  const { criar, buscarJson, dinheiro, hora, sinal, tabela, campo, formulario, recarregar, status, etiqueta, plural, SITUACOES, MOTIVOS, CANAIS } = k
  const semFrete = lista.filter((o) => o.id !== p.id && o.pendencias.includes('frete'))
  const partes = [
    criar('div', { class: 'cartao-topo' }, criar('h1', {}, `Pedido #${p.numero}`), criar('a', { class: 'btn', href: endereco({ pedido: '' }), 'data-icone': 'arrow_back' }, 'Voltar aos pedidos')),
    criar('p', { class: 'apagado' }, `${CANAIS[p.canal]}. ${SITUACOES[p.situacao] ?? 'Aguardando pagamento'}.${p.pagoEm ? ` Pago em ${hora(p.pagoEm)}.` : ''}`),
    p.pendencias.length > 0 && status('atencao', `O lucro aparece quando você informar: ${p.pendencias.map((m) => MOTIVOS[m]).join(', ')}.`),
  ]
  if (p.conta.length) {
    partes.push(tabela('Conta do pedido', [['Item'], ['Valor', true]],
      p.conta.map((l) => [criar('span', {}, l.rotulo, l.origem && etiqueta(l.origem)), dinheiro(l.valor)]),
      ['Lucro', criar('span', { class: sinal(p.lucro) ?? (p.lucro !== null && 'positivo') }, dinheiro(p.lucro))]),
    p.taxaConfirmada !== null && p.taxaEstimada !== null && criar('p', { class: 'apagado' }, `A taxa estimada era ${dinheiro(p.taxaEstimada)}, e a cobrada foi ${dinheiro(p.taxaConfirmada)}.`))
  } else partes.push(criar('p', {}, p.refazendo ? 'Refazendo a conta deste pedido. Abra de novo em alguns minutos.' : 'Cancelado antes do envio: não entra em vendas nem em lucro.'))

  if (p.podeDigitarFrete) {
    const valor = p.freteDigitado === null ? null : (p.freteDigitado / 100).toFixed(2).replace('.', ',')
    partes.push(criar('section', {}, criar('h2', {}, 'Frete pago pela loja'),
      criar('p', { class: 'apagado' }, 'O canal de venda não informou. Digite o valor da etiqueta, ou 0 se a loja não pagou.'),
      formulario([campo('Valor (R$)', 'freteLoja', { inputmode: 'decimal', value: valor })], 'Gravar frete',
        ({ freteLoja }) => gravarFrete({ id: p.id, numero: p.numero, antes: p.freteDigitado }, freteLoja, k), recarregar)))
  }
  if (p.situacao !== 'cancelado' && (p.temEstorno || p.itens.some((i) => i.voltou))) {
    partes.push(criar('section', {}, criar('h2', {}, 'Peças devolvidas'),
      criar('p', { class: 'apagado' }, 'Se a peça voltou em condição de venda, o custo dela sai da conta.'),
      p.itens.map((i) => {
        const voltou = campo(`${i.nome}: quantas voltaram`, 'unidades', {}, Object.fromEntries(Array.from({ length: i.quantidade + 1 }, (_, n) => [n, n || 'Nenhuma'])))
        voltou.querySelector('select').value = i.voltou
        return formulario([voltou], 'Gravar volta', ({ unidades }) => buscarJson(`/api/ajustes/pedidos/${encodeURIComponent(p.id)}`, { voltou: { linha: i.linha, peca: i.peca, unidades: Number(unidades) } }), recarregar, p.podeDigitarFrete)
      })))
  }
  if (semFrete.length) partes.push(criar('div', { class: 'entre' }, criar('span', { class: 'apagado' }, `${plural(semFrete.length, 'pedido', 'pedidos')} ainda sem frete`), criar('a', { class: 'btn', href: endereco({ pedido: semFrete[0].id }) }, `Próximo: #${semFrete[0].numero}`)))
  return criar('aside', { class: 'cartao gaveta' }, partes)
}
