const ESTADOS = { ok: 'Em dia', falhando: 'Falhou agora há pouco, tentando de novo', atrasada: 'Atrasada', nao_configurada: 'Não configurada' }

export async function montar(area, { criar, buscarJson, dinheiro, margem, numero, hora, sinal, tabela, MOTIVOS, CANAIS }) {
  const resumo = await buscarJson('/api/resumo')
  const linha = (rotulo, valor, classe) => criar('div', {}, criar('dt', {}, rotulo), criar('dd', { class: classe }, valor))
  const cartao = (titulo, p) => criar('article', { class: 'cartao' }, criar('h2', {}, titulo),
    criar('dl', { class: 'principal' }, linha('Lucro', p.pedidos && p.incompletos.total === p.pedidos ? 'sem dado' : dinheiro(p.lucro), sinal(p.lucro))),
    criar('dl', {}, linha('Vendas', dinheiro(p.vendas)), linha('Margem', margem(p.margem)), linha('Pedidos', numero(p.pedidos))),
    p.incompletos.total > 0 && criar('p', { class: 'apagado' }, `${p.incompletos.total} fora do lucro por falta de dado`))

  // No começo do mês, os 7 dias alcançam o mês anterior
  const [nome, { incompletos }] = resumo.mes.incompletos.total >= resumo.seteDias.incompletos.total ? ['neste mês', resumo.mes] : ['nos últimos 7 dias', resumo.seteDias]
  area.append(
    criar('h1', {}, 'Hoje'),
    criar('div', { class: 'grade' }, cartao('Hoje', resumo.hoje), cartao('7 dias', resumo.seteDias), cartao('Este mês', resumo.mes)),
    criar('p', { class: 'apagado' }, 'Vendas são o valor das peças, já com desconto e sem o frete. Pedido sem o frete do cliente ou o valor do estorno fica fora até a loja informar. Gastos fixos e anúncios ainda não entram no lucro.'),
  )
  if (resumo.canais.length > 1) {
    area.append(criar('section', {}, criar('h2', {}, 'Este mês, por canal'), tabela('Resultado por canal', [['Canal'], ['Lucro', true], ['Margem', true], ['Vendas', true], ['Pedidos', true], ['Sem dado', true]],
      resumo.canais.map((c) => [CANAIS[c.canal], criar('span', { class: sinal(c.lucro) }, c.incompletos.total === c.pedidos ? 'sem dado' : dinheiro(c.lucro)), margem(c.margem), dinheiro(c.vendas), numero(c.pedidos), numero(c.incompletos.total)]))))
  }
  if (incompletos.total) {
    area.append(criar('section', { class: 'aviso' },
      criar('h2', {}, `Falta dado ${nome}`),
      criar('ul', {}, Object.entries(incompletos.motivos).map(([motivo, total]) => criar('li', {}, `${MOTIVOS[motivo]}: ${total} pedido${total > 1 ? 's' : ''}`))),
      criar('p', {}, criar('a', { href: `#pedidos?situacao=incompleto&de=${resumo.primeiroDia}` }, 'Ver os pedidos'), ' ou ', criar('a', { href: '#ajustes' }, 'cadastrar os custos'), '.')))
  }
  area.append(criar('section', {}, criar('h2', {}, 'Leituras'), criar('div', { class: 'grade' }, resumo.tarefas.map((t) => criar('article', { class: 'cartao' },
    criar('h3', {}, t.nome),
    criar('p', { class: t.situacao === 'atrasada' && (t.ultimaOk || t.erro) ? 'negativo' : null }, t.situacao === 'atrasada' && !t.ultimaOk && !t.erro ? 'Na fila' : ESTADOS[t.situacao]),
    criar('p', { class: 'apagado' }, t.ultimaOk ? `Última leitura: ${hora(t.ultimaOk)}` : 'Ainda não leu nada'),
    t.erro && criar('p', { class: 'apagado' }, `Erro: ${t.erro}`))))))
  area.append(criar('section', { class: 'cartao' }, criar('h2', {}, 'Enviados à mão ou pela IA'),
    criar('ul', {}, resumo.envios.map((e) => criar('li', {}, `${e.nome}: ${e.ultimo ? `último envio em ${hora(e.ultimo)}` : 'nada enviado ainda'}`))),
    criar('p', {}, criar('a', { href: '#importar' }, 'Importar dados'))))
}
