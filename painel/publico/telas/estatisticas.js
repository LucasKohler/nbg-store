const POUCOS = 'poucos dados'

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, filtroDePeriodo, cartao, vazio, barras, tabela, dinheiro, margem, numero, plural, data, hojeAqui, sinal } = k
  const canal = parametros.get('canal')
  const doSite = !canal || canal === 'site'
  const [e, c] = await Promise.all([buscarJson(`/api/estatisticas?${parametros}`), doSite && buscarJson(`/api/carrinhos?${parametros}`)])
  const { recompra: r, envio, problemas, pecas } = e
  const apagado = (...texto) => criar('p', { class: 'apagado' }, texto)
  const decimal = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const emDias = (n) => (n < 1 ? 'menos de 1 dia' : `${decimal(n)} ${decimal(n) === '1' ? 'dia' : 'dias'}`)
  const kpi = (nome, valor, ...nota) => criar('section', { class: 'cartao kpi-cartao c4' }, criar('h2', {}, nome), criar('p', { class: 'kpi' }, valor), nota.length > 0 && apagado(nota))
  /** Taxa com a conta ao lado. Com menos de 20 casos, só a quantidade. */
  const taxa = (nome, { taxa: valor, parte, casos }, um, varios) => kpi(nome, valor === null ? POUCOS : margem(valor), `${numero(parte)} de ${plural(casos, um, varios)}`)
  const peca = ({ id, nome }) => criar('a', { class: 'quebra', href: para('peca', { id }) }, nome)
  const quantas = (n) => (n === 5 ? '5 ou mais peças' : plural(n, 'peça', 'peças'))

  const dosPedidos = e.pedidos ? [
    kpi('Valor médio do pedido', dinheiro(e.valor.medio), plural(e.valor.casos, 'pedido', 'pedidos'), e.valor.casos < e.pedidos && `, e ${numero(e.pedidos - e.valor.casos)} sem valor conhecido`),
    kpi('Pedido do meio', e.valor.mediano === null ? POUCOS : dinheiro(e.valor.mediano), e.valor.mediano === null ? plural(e.valor.casos, 'pedido', 'pedidos') : 'metade dos pedidos vale isso ou menos'),
    kpi('Peças por pedido', decimal(e.pecasPorPedido)),
    cartao('Pedidos por quantidade de peças', { classe: 'c12', lado: 'para ver se o desconto por quantidade compensa' }, tabela('Resultado por quantidade de peças no pedido', [['No pedido'], ['Pedidos', true], ['Vendas', true], ['Valor médio', true], ['Lucro', true], ['Margem', true]],
      e.porQuantidade.map((g) => [criar('span', {}, quantas(g.pecas), g.incompletos > 0 && criar('span', { class: 'apagado' }, ` (${plural(g.incompletos, 'pedido', 'pedidos')} fora do lucro)`)),
        numero(g.pedidos), dinheiro(g.vendas), dinheiro(g.medio), criar('span', { class: sinal(g.lucro) }, dinheiro(g.lucro)), margem(g.margem)]))),
    cartao('Compradas juntas', { classe: 'c12', lado: 'pares em 3 pedidos ou mais' }, e.juntas.length ? tabela('Peças compradas no mesmo pedido', [['Peça'], ['Junto com'], ['Pedidos', true]],
      e.juntas.map((j) => [peca(j.pecas[0]), peca(j.pecas[1]), numero(j.pedidos)])) : vazio('Nenhum par de peças saiu junto em 3 pedidos neste período. Tente um período maior.')),
    cartao('Quem dá o lucro', { classe: 'c12', lado: 'parte do lucro das peças que deram lucro' }, pecas.lista.length ? [
      criar('p', {}, `${plural(pecas.fazem80, 'peça basta', 'peças bastam')} para fazer 80% do lucro, de ${numero(pecas.comLucro)} que deram lucro no período.${pecas.comLucro > pecas.lista.length ? ` Aqui estão as ${pecas.lista.length} maiores.` : ''}`),
      tabela('Peso de cada peça no lucro', [['Peça'], ['Unidades', true], ['Lucro', true], ['Parte', true], ['Somando com as de cima', true]],
        pecas.lista.map((p) => [peca(p), numero(p.unidades), dinheiro(p.lucro), margem(p.parte), margem(p.acumulado)])),
    ] : vazio('Nenhuma peça com lucro calculado neste período.'),
      pecas.prejuizo.pecas > 0 && apagado(`${plural(pecas.prejuizo.pecas, 'peça deu', 'peças deram')} prejuízo, somando ${dinheiro(pecas.prejuizo.valor)}.`),
      pecas.unidadesForaDaConta > 0 && apagado(`${plural(pecas.unidadesForaDaConta, 'unidade está', 'unidades estão')} em pedidos sem lucro calculado e não ${pecas.unidadesForaDaConta === 1 ? 'conta' : 'contam'} aqui.`)),
  ] : cartao('Pedidos', { classe: 'c12' }, vazio('Nenhuma venda neste período.'))

  const { faixas } = envio
  const doEnvio = cartao('Do pagamento ao envio', {},
    criar('p', { class: 'kpi' }, envio.mediana === null ? POUCOS : emDias(envio.mediana)),
    apagado(envio.mediana === null ? `${plural(envio.casos, 'pedido enviado', 'pedidos enviados')} com a data certa. A conta precisa de 20.` : `metade dos ${numero(envio.casos)} pedidos saiu em até esse tempo`),
    envio.casos > 0 && barras([['Até 3 dias', faixas.ate3], ['Mais de 3, até 7 dias', faixas.ate7], ['Mais de 7, até 15 dias', faixas.ate15], ['Mais de 15 dias', faixas.mais15]].map(([nome, n]) => [nome, plural(n, 'pedido', 'pedidos'), n])),
    envio.foraDaConta > 0 && apagado(`A Nuvemshop não informa o dia do envio. Por isso ${plural(envio.foraDaConta, 'pedido', 'pedidos')} do site, de antes de ${data(envio.siteDesde)}, ${envio.foraDaConta === 1 ? 'fica' : 'ficam'} de fora.`))
  const aEnviar = cartao('Esperando envio agora', {}, criar('p', { class: 'kpi' }, numero(envio.esperando.pedidos)),
    envio.esperando.pedidos > 0 && [apagado(`O mais antigo foi pago há ${plural(envio.esperando.maisAntigoEmDias, 'dia', 'dias')}.`), criar('p', {}, criar('a', { href: para('pedidos', { situacao: 'pago', de: envio.esperando.desde, ate: hojeAqui() }) }, 'Ver esses pedidos'))])

  const pecaDoCarrinho = (p) => (p.id ? peca(p) : criar('span', { class: 'quebra' }, p.nome))
  const total = c && c.abandonados.carrinhos + c.recuperados.carrinhos
  const dosCarrinhos = !c ? null : cartao('Carrinhos abandonados', { classe: 'c12', lado: 'só no site' }, !c.lido ? vazio('O painel ainda não leu os carrinhos da loja.') : !total ? vazio('Nenhum carrinho guardado neste período.') : [
    criar('div', { class: 'linha-valor' }, criar('p', { class: 'kpi' }, numero(c.abandonados.carrinhos)), criar('p', {}, `somando ${dinheiro(c.abandonados.valor)}`)),
    c.recuperados.carrinhos > 0 && apagado(`${plural(c.recuperados.carrinhos, 'outro virou pedido', 'outros viraram pedido')} depois de parado, com ${dinheiro(c.recuperados.valor)}.`),
    c.pecas.length > 0 && tabela('Peças nos carrinhos abandonados', [['Peça'], ['Carrinhos', true], ['Unidades', true]], c.pecas.map((p) => [pecaDoCarrinho(p), numero(p.carrinhos), numero(p.unidades)])),
  ], c.lido && apagado(`A Nuvemshop só entrega 30 dias de carrinhos, e só os que ainda estão parados. Quem comprou antes de o painel ler não aparece aqui. ${c.desde ? `O primeiro guardado é de ${data(c.desde)}.` : 'Nenhum foi guardado ainda.'}`))

  const daRecompra = r.estado !== 'ok' ? cartao('Clientes que voltam', { classe: 'c12' }, vazio(r.estado === 'so_site' ? 'Só o site diz quem é o cliente. Troque o canal para ver.'
    : 'Os números de clientes ainda estão sendo preparados. O painel está lendo os pedidos antigos da loja.')) : [
    taxa('Clientes que voltaram', r.voltaram, 'cliente', 'clientes'),
    taxa('Voltaram em 90 dias', r.em90Dias, 'cliente com 90 dias ou mais', 'clientes com 90 dias ou mais'),
    kpi('Tempo até voltar', r.diasAteVoltar.mediana === null ? POUCOS : emDias(r.diasAteVoltar.mediana), r.diasAteVoltar.mediana === null ? plural(r.diasAteVoltar.casos, 'cliente voltou', 'clientes voltaram') : 'metade de quem voltou levou esse tempo ou menos'),
    cartao('Quantas vezes cada cliente comprou', { lado: 'todo o histórico do site' }, r.clientes ? barras(r.vezes.map((n, i) => [i === 3 ? '4 vezes ou mais' : plural(i + 1, 'vez', 'vezes'), plural(n, 'cliente', 'clientes'), n])) : vazio('Nenhum cliente identificado ainda.')),
    cartao('Quanto cada cliente já gastou', { lado: 'média por cliente do site' }, criar('p', { class: 'kpi' }, dinheiro(r.valorPorCliente.medio)),
      r.valorPorCliente.desde && apagado(`${plural(r.valorPorCliente.clientes, 'cliente', 'clientes')}, contando só os pedidos que estão no painel, desde ${data(r.valorPorCliente.desde)}.`)),
  ]
  const titulo = (texto, nota) => criar('div', { class: 'cartao-topo c12' }, criar('h2', {}, texto), nota && criar('span', { class: 'apagado' }, nota))

  por(area, cabecalho('Estatísticas', filtroDePeriodo(parametros, ir)),
    criar('div', { class: 'grade' }, dosPedidos, doEnvio, aEnviar,
      taxa('Pedidos não pagos', problemas.naoPagos, 'pedido feito', 'pedidos feitos'), taxa('Cancelados depois de pagos', problemas.cancelados, 'pedido pago', 'pedidos pagos'), taxa('Devolvidos', problemas.devolvidos, 'pedido pago', 'pedidos pagos'),
      dosCarrinhos,
      r.estado === 'ok' && titulo('Clientes do site', r.desde ? `todo o histórico, desde ${data(r.desde)}, e não só o período` : null), daRecompra))
}
