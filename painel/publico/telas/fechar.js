const maiuscula = (texto) => texto[0].toUpperCase() + texto.slice(1)

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, campo, cartao, aviso, status, tabela, variacao, recarregar, opcoesDeMes, dinheiro, data, plural, lucroDe, nomeDoMes, sinal, MOTIVOS } = k
  const f = await buscarJson(`/api/fechamento${parametros.get('mes') ? `?mes=${encodeURIComponent(parametros.get('mes'))}` : ''}`)
  const { mes, atual, antes, fechado } = f
  const nome = nomeDoMes(mes)
  const [de, ate] = [`${mes}-01`, new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10)]
  const periodo = { de, ate, canal: '' }

  const escolha = campo('Mês', 'mes', {}, opcoesDeMes(f.hoje, mes))
  escolha.querySelector('select').value = mes
  escolha.addEventListener('change', (e) => ir(new URLSearchParams({ mes: e.target.value })))
  const topo = cabecalho(`Fechar ${nome}`, criar('div', { class: 'filtros' }, escolha))
  topo.prepend(criar('a', { class: 'btn', href: para('financeiro', periodo), 'data-icone': 'arrow_back' }, 'Financeiro'))
  por(area, topo)
  if (fechado) return por(area, mesFechado())

  por(area, criar('p', { class: 'apagado' }, `Os números de ${nome} ficam guardados. Você pode reabrir quando quiser.`), ...passos())

  function mesFechado() {
    const erro = criar('div')
    return cartao(`${maiuscula(nome)} está fechado`, { lado: `por ${fechado.por}` },
      status('bom', `Fechado em ${data(fechado.em)}`),
      criar('div', { class: 'linha-valor' }, criar('p', { class: `destaque ${sinal(fechado.lucroFinal) ?? ''}` }, dinheiro(fechado.lucroFinal)), criar('span', { class: 'apagado' }, 'de lucro final guardado')),
      fechado.diferenca && aviso('atencao', k.mudouDepois(fechado.lucroFinal, fechado.diferenca)),
      criar('p', { class: 'apagado' }, 'Ao reabrir, as telas voltam a mostrar a conta de hoje. Este fechamento continua no histórico do banco.'), erro,
      criar('div', { class: 'atalhos' }, criar('button', {
        class: 'btn', type: 'button', async onclick(e) {
          const botao = e.currentTarget
          botao.disabled = true
          try { await buscarJson('/api/fechamento/reabrir', { mes }); await recarregar() } catch (falha) { botao.disabled = false; erro.replaceChildren(aviso('ruim', falha.message)) }
        },
      }, `Reabrir ${nome}`)))
  }

  function passos() {
    const itens = f.itens.map((i) => {
      if (i.chave === 'pedidos') {
        const { total, motivos } = atual.incompletos
        if (i.ok) return [i, 'Todos os pedidos têm a conta completa', plural(atual.pedidos, 'pedido', 'pedidos')]
        if (!atual.pedidos) return [i, 'Nenhum pedido neste mês', 'Confira se as vendas já foram lidas ou importadas.']
        const falta = Object.entries(motivos).map(([motivo, n]) => `${MOTIVOS[motivo]} (${n})`).join(', ')
        return [i, `${plural(total, 'pedido', 'pedidos')} sem a conta completa`, `${falta ? `Falta: ${falta}. ` : ''}${total === 1 ? 'Ele fica' : 'Eles ficam'} fora do lucro.`, 'Completar', para('pedidos', { ...periodo, situacao: motivos.frete === total ? 'sem_frete' : 'incompleto' })]
      }
      if (i.chave === 'gastos') return i.ok ? [i, 'Gastos fixos cadastrados', dinheiro(atual.gastos.totalFixos), 'Rever', para('gastos', { mes })] : [i, 'Sem gastos fixos cadastrados', 'Sem eles não dá para saber o lucro final.', 'Cadastrar gastos', para('gastos', { mes })]
      if (i.chave === 'anuncios') return i.ok ? [i, 'Anúncios lançados', dinheiro(atual.gastos.totalAnuncios), 'Rever', para('gastos', { mes })] : [i, 'Nenhum anúncio lançado', 'Se você anunciou neste mês, lance o valor antes de fechar.', 'Lançar', para('gastos', { mes })]
      return i.ok ? [i, `${i.nome} em dia`, `Último envio em ${data(i.ultimo)}`] : [i, `${i.nome} pode estar incompleta`, `O último envio foi em ${data(i.ultimo)}, antes do fim do mês.`, 'Enviar relatório', para('importar')]
    })
    const pendentes = itens.filter(([i]) => !i.ok).length
    const impede = {
      andamento: `${maiuscula(nome)} ainda não acabou. Dá para fechar a partir de ${data(f.liberadoEm)}.`,
      leitura: `Os pedidos da loja ainda não foram lidos até o fim de ${nome}. Volte depois da próxima leitura.`,
      gastos: `Cadastre os gastos fixos de ${nome} para poder fechar.`,
      sem_lucro: `Nenhum pedido de ${nome} tem a conta completa.`,
    }[f.bloqueio]
    const conta = [['Lucro dos pedidos', lucroDe(atual)], ...(atual.gastos ? [['Anúncios', -atual.gastos.totalAnuncios || 0], ['Gastos fixos', -atual.gastos.totalFixos || 0]] : [])]
    const mudou = antes && variacao(atual.lucroFinal, antes.lucroFinal)
    const erro = criar('div')
    const botao = (texto, onclick, classe = '', disabled = false) => criar('button', { class: `btn ${classe}`, type: 'button', onclick, disabled }, texto)

    const partes = [
      cartao('1. Pendências', { lado: pendentes ? plural(pendentes, 'pendência', 'pendências') : 'tudo certo' },
        impede && aviso('atencao', impede),
        criar('ul', { class: 'lista pendencias' }, itens.map(([i, titulo, nota, acao, href]) => criar('li', {},
          criar('div', {}, status(i.ok ? 'bom' : 'atencao', i.ok ? 'Certo' : 'Atenção'), criar('p', {}, criar('strong', {}, titulo)), criar('p', { class: 'apagado' }, nota)),
          acao && criar('a', { class: 'btn', href }, acao)))),
        criar('div', { class: 'atalhos' }, botao(pendentes ? 'Conferir mesmo assim' : 'Conferir', () => mostrar(1), 'principal', Boolean(f.bloqueio)))),
      cartao('2. Conferir', { lado: nome },
        tabela(`Conta de ${nome}`, [['Linha'], ['Valor', true]], conta.map(([linha, valor]) => [linha, dinheiro(valor)]), ['Lucro final', dinheiro(atual.lucroFinal)]),
        antes ? criar('div', { class: 'linha-valor' }, mudou, criar('span', { class: 'apagado' }, `${nomeDoMes(antes.mes)}: ${dinheiro(antes.lucroFinal)}`)) : criar('p', { class: 'apagado' }, 'Sem lucro final no mês anterior para comparar.'),
        atual.incompletos.total > 0 && criar('p', { class: 'apagado' }, `${plural(atual.incompletos.total, 'pedido ficou', 'pedidos ficaram')} fora por falta de dado.`),
        criar('div', { class: 'atalhos' }, botao('Voltar', () => mostrar(0)), botao('Avançar para fechar', () => mostrar(2), 'principal'))),
      cartao('3. Fechar', { lado: nome },
        criar('p', {}, 'O lucro final guardado será de ', criar('strong', {}, dinheiro(atual.lucroFinal)), '. Se um pedido mudar depois, o painel avisa e mantém este número.'), erro,
        criar('div', { class: 'atalhos' }, botao('Voltar', () => mostrar(1)), botao(`Fechar ${nome}`, async (e) => {
          const este = e.currentTarget
          este.disabled = true
          try {
            await buscarJson('/api/fechamento', { mes, lucroFinal: atual.lucroFinal })
            await recarregar()
          } catch (falha) {
            este.disabled = false
            erro.replaceChildren(aviso('ruim', falha.message, botao('Conferir de novo', () => recarregar())))
          }
        }, 'principal'))),
    ]
    const mostrar = (qual) => {
      partes.forEach((parte, i) => { parte.hidden = i !== qual })
      const titulo = partes[qual].querySelector('h2')
      titulo.tabIndex = -1
      titulo.focus()
    }
    partes.forEach((parte, i) => { parte.hidden = i > 0 })
    return partes
  }
}
