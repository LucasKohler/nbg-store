// Para voltar do pedido com os mesmos filtros
let ultimaLista = ''

export async function montar(area, k) {
  const { criar, parametros } = k
  const aberto = parametros.get('pedido')
  return aberto ? abrirPedido(area, aberto, k) : listar(area, k, criar)
}

async function listar(area, k, criar) {
  const { buscarJson, dinheiro, data, sinal, tabela, filtros, camposDePeriodo, campo, parametros, ir, SITUACOES, MOTIVOS, CANAIS } = k
  ultimaLista = String(parametros)
  const { pedidos, proxima } = await buscarJson(`/api/pedidos?${parametros}`)
  const pagina = Number(parametros.get('pagina') ?? 1)
  const irPara = (n) => { const novos = new URLSearchParams(parametros); novos.set('pagina', n); ir(novos) }
  area.append(
    criar('h1', {}, 'Pedidos'),
    filtros(parametros, [...camposDePeriodo(), campo('Situação', 'situacao', {}, { '': 'Todas', ...SITUACOES, incompleto: 'Incompletos' }), campo('Canal', 'canal', {}, { '': 'Todos', ...CANAIS })], ir),
    criar('p', { class: 'apagado' }, 'Sem datas, mostra o mês atual.'),
    pedidos.length ? tabela('Pedidos', [['Pedido'], ['Lucro', true], ['Vendas', true], ['Situação'], ['Canal'], ['Pago em']], pedidos.map((p) => [
      criar('a', { href: `#pedidos?pedido=${encodeURIComponent(p.id)}` }, `#${p.numero}`),
      p.lucro === null ? criar('span', { class: 'apagado' }, !p.pendencias.length ? 'refazendo a conta' : p.pendencias.map((m) => criar('span', { class: 'falta' }, `falta ${MOTIVOS[m]}`))) : criar('span', { class: sinal(p.lucro) }, dinheiro(p.lucro)),
      dinheiro(p.vendas), SITUACOES[p.situacao] ?? p.situacao, CANAIS[p.canal], data(p.pagoEm),
    ])) : criar('p', { class: 'aviso' }, 'Nenhum pedido pago neste filtro.'),
    criar('div', { class: 'filtros' },
      pagina > 1 && criar('button', { type: 'button', onclick: () => irPara(pagina - 1) }, 'Página anterior'),
      proxima && criar('button', { type: 'button', onclick: () => irPara(proxima) }, 'Próxima página')),
  )
}

async function abrirPedido(area, id, { criar, buscarJson, dinheiro, hora, sinal, tabela, campo, formulario, lerDecimal, recarregar, SITUACOES, MOTIVOS, CANAIS }) {
  const p = await buscarJson(`/api/pedidos/${encodeURIComponent(id)}`)
  const gravar = (corpo) => buscarJson(`/api/ajustes/pedidos/${encodeURIComponent(id)}`, corpo)
  area.append(
    criar('p', {}, criar('a', { href: `#pedidos${ultimaLista && `?${ultimaLista}`}` }, 'Voltar aos pedidos')),
    criar('h1', {}, `Pedido #${p.numero}`),
    criar('p', {}, `${CANAIS[p.canal]}. ${SITUACOES[p.situacao] ?? 'Aguardando pagamento'}.${p.pagoEm ? ` Pago em ${hora(p.pagoEm)}.` : ''}`),
  )
  if (p.pendencias.length) area.append(criar('p', { class: 'aviso' }, `O lucro aparece quando você informar: ${p.pendencias.map((m) => MOTIVOS[m]).join(', ')}.`))
  if (p.conta.length) {
    const origem = (l) => (l.origem ? criar('span', { class: 'apagado' }, ` (${l.origem})`) : null)
    area.append(criar('section', {}, criar('h2', {}, 'A conta'), tabela('Conta do pedido', [['Item'], ['Valor', true]],
      p.conta.map((l) => [criar('span', {}, l.rotulo, origem(l)), criar('span', { class: sinal(l.valor) }, dinheiro(l.valor))]),
      ['Lucro', criar('span', { class: sinal(p.lucro) }, dinheiro(p.lucro))]),
    p.taxaConfirmada !== null && p.taxaEstimada !== null && criar('p', { class: 'apagado' }, `A taxa estimada era ${dinheiro(p.taxaEstimada)}, e a cobrada foi ${dinheiro(p.taxaConfirmada)}.`)))
  } else area.append(criar('p', { class: 'aviso' }, p.refazendo ? 'Refazendo a conta deste pedido. Abra de novo em alguns minutos.' : 'Cancelado antes do envio: não entra em vendas nem em lucro.'))

  if (p.podeDigitarFrete) {
    const valor = p.freteDigitado === null ? null : (p.freteDigitado / 100).toFixed(2).replace('.', ',')
    area.append(criar('section', { class: 'cartao' }, criar('h2', {}, 'Frete pago pela loja'),
      criar('p', { class: 'apagado' }, 'O canal de venda não informou. Digite o valor da etiqueta, ou 0 se a loja não pagou.'),
      formulario([campo('Valor (R$)', 'freteLoja', { inputmode: 'decimal', value: valor })], 'Gravar frete', ({ freteLoja }) => gravar({ freteLoja: lerDecimal(freteLoja) ?? '' }), recarregar)))
  }
  if (p.situacao !== 'cancelado' && (p.temEstorno || p.itens.some((i) => i.voltou))) {
    area.append(criar('section', { class: 'cartao' }, criar('h2', {}, 'Peças devolvidas'),
      criar('p', { class: 'apagado' }, 'Se a peça voltou em condição de venda, o custo dela sai da conta.'),
      p.itens.map((i) => {
        const voltou = campo(`${i.nome}: quantas voltaram`, 'unidades', {}, Object.fromEntries(Array.from({ length: i.quantidade + 1 }, (_, n) => [n, n || 'Nenhuma'])))
        voltou.querySelector('select').value = i.voltou
        return formulario([voltou], 'Gravar volta', ({ unidades }) => gravar({ voltou: { linha: i.linha, peca: i.peca, unidades: Number(unidades) } }), recarregar)
      })))
  }
}
