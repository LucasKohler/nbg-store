const DIAS = [['Seg', 1], ['Ter', 2], ['Qua', 3], ['Qui', 4], ['Sex', 5], ['Sáb', 6], ['Dom', 0]]
const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const CLIENTES = { novo: 'Cliente novo', voltou: 'Voltou a comprar', sem_dado: 'Sem dado do cliente' }
const ESTADOS = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
}
const faixa = (i) => `${i * 4}h às ${i * 4 + 4}h`

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, avisoDeFechado, cabecalho, filtroDePeriodo, comparacao, cartao, vazio, variacao, barras, colunas, tabela, faltaConectar, lucroDe, dinheiro, margem, numero, plural, diaCurto, sinal, CANAIS, REGRAS } = k
  const canal = parametros.get('canal')
  const doSite = !canal || canal === 'site'
  const [{ periodo, atual, antes, dias, horarios, formas, canais }, origem] = await Promise.all([buscarJson(`/api/resumo?${parametros}`), doSite && buscarJson(`/api/clientes?${parametros}`)])
  /** Uma linha por grupo de pedidos. A conta é a mesma das outras telas. */
  const quadro = (legenda, titulo, lista, nome, comDesconto) => tabela(legenda, [[titulo], ['Pedidos', true], ['Vendas', true], ...(comDesconto ? [['Desconto', true]] : []), ['Lucro', true], ['Margem', true]],
    lista.map((l) => [criar('span', { class: 'quebra' }, nome(l.chave), l.incompletos.total > 0 && criar('span', { class: 'apagado' }, ` (${plural(l.incompletos.total, 'pedido', 'pedidos')} fora do lucro)`)),
      numero(l.pedidos), dinheiro(l.vendas), ...(comDesconto ? [dinheiro(l.desconto)] : []), criar('span', { class: sinal(lucroDe(l)) }, dinheiro(lucroDe(l))), margem(l.margem)]))
  const semVenda = () => vazio('Nenhuma venda do site neste período.')
  const deOndeVem = !doSite ? cartao('Clientes, cupons e estados', { classe: 'c12' }, vazio('Esses dados só existem para os pedidos do site.')) : [
    cartao('Clientes', { classe: 'c12', lado: 'só no site' }, origem.preparando ? vazio('Os números de clientes ainda estão sendo preparados. O painel está lendo os pedidos antigos da loja, para saber quem já tinha comprado.')
      : origem.clientes.length ? quadro('Resultado por tipo de cliente', 'Cliente', origem.clientes, (c) => CLIENTES[c]) : semVenda()),
    cartao('Cupons', { classe: 'c12', lado: 'só no site' }, origem.cupons.length ? [quadro('Resultado por cupom', 'Cupom', origem.cupons, (c) => c ?? 'Sem cupom', true), criar('p', { class: 'apagado' }, 'O desconto já está fora das vendas e do lucro.')] : semVenda()),
    cartao('Estados', { classe: 'c12', lado: 'só no site, pelo endereço de entrega' }, origem.estados.length ? quadro('Resultado por estado', 'Estado', origem.estados, (e) => ESTADOS[e] ?? 'Sem estado') : semVenda()),
  ]
  const maior = Math.max(...horarios.flat())
  const picos = horarios.flatMap((linha, i) => linha.map((n, d) => [n, i, d])).filter(([n]) => n && n === maior)
  const kpi = (nome, valor, agora, passado, formatar) => criar('section', { class: 'cartao kpi-cartao c4' }, criar('h2', {}, nome), criar('div', { class: 'linha-valor' }, criar('p', { class: 'kpi' }, valor), variacao(agora, passado)), antes && criar('p', { class: 'apagado' }, `antes: ${formatar(passado)}`))
  por(area,
    cabecalho('Vendas', filtroDePeriodo(parametros, ir, { anterior: comparacao(antes) })),
    avisoDeFechado(atual, para('fechar', { mes: periodo.ate.slice(0, 7) })),
    criar('div', { class: 'grade' },
      kpi('Vendas', dinheiro(atual.vendas), atual.vendas, antes?.vendas, dinheiro), kpi('Pedidos', numero(atual.pedidos), atual.pedidos, antes?.pedidos, numero), kpi('Ticket médio', dinheiro(atual.medio), atual.medio, antes?.medio, dinheiro),
      atual.pedidos ? [
        cartao('Vendas por dia', { classe: 'c12' }, colunas({
          rotulo: 'Vendas por dia. Use as setas para trocar de dia.', cheia: true, eixo: (v) => `R$ ${numero(Math.round(v / 100))}`,
          itens: dias.map((d) => ({ nome: diaCurto(d.dia), valor: d.vendas })),
          frase: (i) => [criar('strong', {}, diaCurto(dias[i].dia)), `${dinheiro(dias[i].vendas)}, ${plural(dias[i].pedidos, 'pedido', 'pedidos')}`],
        })),
        cartao('Quando compram', { lado: 'pedidos por dia e horário' },
          criar('p', { class: 'apagado' }, picos.length === 1 ? `O horário mais forte foi ${DIAS_LONGOS[picos[0][2]]}, das ${faixa(picos[0][1])}, com ${plural(maior, 'pedido', 'pedidos')}.` : 'Ainda não há um horário que se destaque.'),
          criar('table', { class: 'calor' }, criar('thead', {}, criar('tr', {}, criar('td', {}), DIAS.map(([nome]) => criar('th', { scope: 'col' }, nome)))),
            criar('tbody', {}, horarios.map((linha, i) => criar('tr', {}, criar('th', { scope: 'row' }, `${i * 4}–${i * 4 + 4}h`), DIAS.map(([, d]) => criar('td', { class: linha[d] ? `n${Math.ceil((linha[d] / maior) * 5)}` : null }, numero(linha[d])))))))),
        cartao('Forma de pagamento', { lado: 'só no site' }, formas.length ? barras(formas.map((f) => [REGRAS[f.regra], plural(f.pedidos, 'pedido', 'pedidos'), f.pedidos])) : vazio('Nenhuma venda do site neste período.')),
        cartao('Por canal', { classe: 'c12' }, tabela('Resultado por canal', [['Canal'], ['Vendas', true], ['Pedidos', true], ['Ticket médio', true], ['Lucro', true], ['Margem', true]],
          canais.map((c) => [CANAIS[c.canal], dinheiro(c.vendas), numero(c.pedidos), dinheiro(c.medio), criar('span', { class: sinal(lucroDe(c)) }, dinheiro(lucroDe(c))), margem(c.margem)]))),
        deOndeVem,
      ] : cartao('Vendas por dia', { classe: 'c12' }, vazio('Nenhuma venda neste período.'))),
    faltaConectar([['Visitas, origem e caminho até a compra', 'Precisa ligar o Google Analytics da loja.']]),
  )
}
