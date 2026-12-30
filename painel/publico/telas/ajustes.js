const ABAS = [['Custos e taxas', ''], ['Peças', 'pecas'], ['Conexões', 'conexoes']]
const ESTADOS = { ok: ['bom', 'Em dia'], falhando: ['atencao', 'Falhou agora há pouco, tentando de novo'], atrasada: ['ruim', 'Atrasada'], nao_configurada: ['atencao', 'Não conectada'] }

export async function montar(area, k) {
  const { por, parametros, para, cabecalho, atalhos } = k
  const aba = ABAS.some((a) => a[1] === parametros.get('aba')) ? parametros.get('aba') : ''
  por(area, cabecalho('Ajustes'), atalhos('Partes dos ajustes', ABAS.map(([nome, valor]) => [nome, para('ajustes', { aba: valor }), aba === valor])))
  if (aba === 'conexoes') await conexoes(area, k)
  else await cadastros(area, aba, k)
}

async function conexoes(area, { criar, por, buscarJson, cartao, status, hora, para }) {
  const { tarefas, envios } = await buscarJson('/api/resumo')
  const situacao = (t) => (t.situacao === 'atrasada' && !t.ultimaOk && !t.erro ? status('atencao', 'Na fila') : status(...ESTADOS[t.situacao]))
  por(area,
    cartao('Leituras automáticas', {}, criar('ul', { class: 'lista' }, tarefas.map((t) => criar('li', {},
      criar('div', {}, criar('strong', {}, t.nome), criar('p', { class: 'apagado' }, t.ultimaOk ? `Última leitura: ${hora(t.ultimaOk)}` : 'Ainda não leu nada'), t.erro && criar('p', { class: 'apagado' }, `Erro: ${t.erro}`)), situacao(t))))),
    cartao('Enviados à mão ou pela IA', { lado: criar('a', { href: para('importar') }, 'Importar dados') }, criar('ul', { class: 'lista' }, envios.map((e) => criar('li', {}, criar('strong', {}, e.nome), criar('span', { class: 'apagado' }, e.ultimo ? `último envio em ${hora(e.ultimo)}` : 'nada enviado ainda'))))))
}

async function cadastros(area, aba, k) {
  const { criar, por, buscarJson, dinheiro, data, taxa, tabela, campo, formulario, filtros, cartao, vazio, lerDecimal, parametros, ir, recarregar, TIPOS, REGRAS } = k
  const { hoje, custos, taxas, pecas } = await buscarJson(`/api/ajustes?${parametros}`)
  const CUSTOS = { ...Object.fromEntries(Object.entries(TIPOS).map(([t, nome]) => [`tipo:${t}`, `Peça ${nome.toLowerCase()}`])), embalagem: 'Embalagem por pedido' }
  const vigencia = () => campo('Vale desde', 'valeDesde', { type: 'date', value: hoje })
  // Valor ilegível segue como texto, e o servidor aponta o campo
  const centavos = (texto) => lerDecimal(texto) ?? ''
  const nomeDoCusto = (c) => (c.alvo === 'imposto' ? 'Imposto sobre as vendas' : CUSTOS[c.alvo] ?? c.nome ?? c.alvo)

  /** O primeiro de cada grupo que já vale é o atual; os outros ficam no histórico. */
  const comAtual = (linhas, chave) => {
    const vistos = new Set()
    return linhas.map((l) => {
      const atual = l.valeDesde <= hoje && !vistos.has(l[chave])
      if (atual) vistos.add(l[chave])
      return { ...l, estado: atual ? 'atual' : l.valeDesde > hoje ? 'futuro' : 'anterior' }
    })
  }
  const historico = (legenda, linhas, nome, valor) => {
    const montarTabela = (lista) => tabela(legenda, [['Item'], ['Valor', true], ['Vale desde'], ['Quem']], lista.map((l) => [nome(l), valor(l), data(l.valeDesde) + (l.estado === 'futuro' ? ' (futuro)' : ''), l.criadoPor]))
    const antigos = linhas.filter((l) => l.estado === 'anterior')
    const usados = linhas.filter((l) => l.estado !== 'anterior')
    return [usados.length ? montarTabela(usados) : vazio('Nada cadastrado ainda.'),
      antigos.length ? criar('details', {}, criar('summary', {}, `Valores anteriores (${antigos.length})`), montarTabela(antigos)) : '']
  }

  if (aba === 'pecas') return montarPecas()
  por(area,
    criar('p', { class: 'apagado' }, 'Um valor novo vale a partir da data escolhida. Use uma data passada para completar pedidos antigos.'),
    cartao('Custos', {}, ...historico('Custos', comAtual(custos, 'alvo'), nomeDoCusto, (c) => (c.alvo === 'imposto' ? taxa(c.valor) : dinheiro(c.valor)))),
    criar('div', { class: 'grade' },
      cartao('Peças e embalagem', {}, formulario(
        [campo('Custo de', 'alvo', {}, CUSTOS), campo('Valor (R$)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar custo',
        (d) => buscarJson('/api/ajustes/custos', { ...d, valor: centavos(d.valor) }), recarregar)),
      cartao('Imposto', {}, criar('p', { class: 'apagado' }, 'Alíquota efetiva do Simples, sobre o valor das peças.'), formulario(
        [campo('Alíquota (%)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar imposto',
        (d) => buscarJson('/api/ajustes/custos', { ...d, alvo: 'imposto', valor: centavos(d.valor) }), recarregar, true))),
    cartao('Taxas de pagamento', {},
      criar('p', { class: 'apagado' }, 'Valem enquanto a Nuvemshop não informa a taxa cobrada. Confira com o contrato do Nuvem Pago.'),
      ...historico('Taxas', comAtual(taxas, 'regra'), (t) => REGRAS[t.regra] ?? t.regra, (t) => taxa(t.percentual) + (t.fixo ? ` + ${dinheiro(t.fixo)}` : '')),
      formulario([campo('Forma', 'regra', {}, REGRAS), campo('Percentual (%)', 'percentual', { inputmode: 'decimal' }), campo('Fixo (R$)', 'fixo', { inputmode: 'decimal', value: '0,00' }), vigencia()],
        'Gravar taxa', (d) => buscarJson('/api/ajustes/taxas', { ...d, percentual: centavos(d.percentual), fixo: centavos(d.fixo) }), recarregar, true)),
  )

  function montarPecas() {
    por(area,
      filtros(parametros, [criar('input', { type: 'hidden', name: 'aba', value: 'pecas' }), campo('Buscar pelo nome', 'busca', { type: 'search' })], ir),
      criar('p', { class: 'apagado' }, parametros.get('busca') ? `${pecas.length} peça${pecas.length === 1 ? '' : 's'}, no máximo 30 por busca.`
        : pecas.length ? 'Estas peças estão sem tipo.' : 'Todas as peças têm tipo. Busque para corrigir ou dar um custo próprio.'),
      criar('div', { class: 'grade' }, pecas.map((p) => {
        const tipos = campo('Tipo', 'tipo', {}, { ...(!p.tipo && { '': 'Escolha' }), ...TIPOS })
        tipos.querySelector('select').value = p.tipo ?? ''
        return cartao(p.nome, { classe: 'c4' },
          formulario([tipos], 'Gravar tipo', (d) => buscarJson(`/api/ajustes/pecas/${encodeURIComponent(p.id)}`, d), recarregar, true),
          criar('details', {}, criar('summary', {}, 'Custo só desta peça'), formulario(
            [campo('Valor (R$)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar custo',
            (d) => buscarJson('/api/ajustes/custos', { ...d, alvo: `peca:${p.id}`, valor: centavos(d.valor) }), recarregar, true)))
      })))
  }
}
