export async function montar(area, k) {
  const { criar, buscarJson, dinheiro, data, taxa, tabela, campo, formulario, filtros, lerDecimal, parametros, ir, recarregar, TIPOS } = k
  const { hoje, custos, taxas, pecas } = await buscarJson(`/api/ajustes?${parametros}`)
  const CUSTOS = { ...Object.fromEntries(Object.entries(TIPOS).map(([t, nome]) => [`tipo:${t}`, `Peça ${nome.toLowerCase()}`])), embalagem: 'Embalagem por pedido' }
  const REGRAS = { pix: 'Pix', boleto: 'Boleto', debito: 'Débito', outro: 'Outra forma', ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`cartao_${i + 1}x`, `Cartão em ${i + 1}x`])) }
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
    return [usados.length ? montarTabela(usados) : criar('p', { class: 'aviso' }, 'Nada cadastrado ainda.'),
      antigos.length ? criar('details', {}, criar('summary', {}, `Valores anteriores (${antigos.length})`), montarTabela(antigos)) : '']
  }

  area.append(
    criar('h1', {}, 'Ajustes'),
    criar('p', { class: 'apagado' }, 'Um valor novo vale a partir da data escolhida. Use uma data passada para completar pedidos antigos.'),
    criar('p', {}, criar('a', { href: '#importar' }, 'Importar pedidos da Shopee e do TikTok Shop, ou vídeos do TikTok')),
    criar('section', {}, criar('h2', {}, 'Custos'),
      ...historico('Custos', comAtual(custos, 'alvo'), nomeDoCusto, (c) => (c.alvo === 'imposto' ? taxa(c.valor) : dinheiro(c.valor))),
      criar('div', { class: 'grade' },
        criar('div', { class: 'cartao' }, criar('h3', {}, 'Peças e embalagem'), formulario(
          [campo('Custo de', 'alvo', {}, CUSTOS), campo('Valor (R$)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar custo',
          (d) => buscarJson('/api/ajustes/custos', { ...d, valor: centavos(d.valor) }), recarregar)),
        criar('div', { class: 'cartao' }, criar('h3', {}, 'Imposto'), criar('p', { class: 'apagado' }, 'Alíquota efetiva do Simples, sobre o valor das peças.'), formulario(
          [campo('Alíquota (%)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar imposto',
          (d) => buscarJson('/api/ajustes/custos', { ...d, alvo: 'imposto', valor: centavos(d.valor) }), recarregar)))),
    criar('section', {}, criar('h2', {}, 'Taxas de pagamento'),
      criar('p', { class: 'apagado' }, 'Valem enquanto a Nuvemshop não informa a taxa cobrada. Confira com o contrato do Nuvem Pago.'),
      ...historico('Taxas', comAtual(taxas, 'regra'), (t) => REGRAS[t.regra] ?? t.regra, (t) => taxa(t.percentual) + (t.fixo ? ` + ${dinheiro(t.fixo)}` : '')),
      criar('div', { class: 'cartao' }, formulario(
        [campo('Forma', 'regra', {}, REGRAS), campo('Percentual (%)', 'percentual', { inputmode: 'decimal' }), campo('Fixo (R$)', 'fixo', { inputmode: 'decimal', value: '0,00' }), vigencia()],
        'Gravar taxa', (d) => buscarJson('/api/ajustes/taxas', { ...d, percentual: centavos(d.percentual), fixo: centavos(d.fixo) }), recarregar))),
    criar('section', {}, criar('h2', {}, 'Tipo e custo de uma peça'),
      filtros(parametros, [campo('Buscar pelo nome', 'busca', { type: 'search' })], ir),
      criar('p', { class: 'apagado' }, parametros.get('busca') ? `${pecas.length} peça${pecas.length === 1 ? '' : 's'}, no máximo 30 por busca.`
        : pecas.length ? 'Estas peças estão sem tipo.' : 'Todas as peças têm tipo. Busque para corrigir ou dar um custo próprio.'),
      criar('div', { class: 'grade' }, pecas.map((p) => {
        const tipos = campo('Tipo', 'tipo', {}, { ...(!p.tipo && { '': 'Escolha' }), ...TIPOS })
        tipos.querySelector('select').value = p.tipo ?? ''
        return criar('div', { class: 'cartao' }, criar('h3', {}, p.nome),
          formulario([tipos], 'Gravar tipo', (d) => buscarJson(`/api/ajustes/pecas/${encodeURIComponent(p.id)}`, d), recarregar),
          criar('details', {}, criar('summary', {}, 'Custo só desta peça'), formulario(
            [campo('Valor (R$)', 'valor', { inputmode: 'decimal' }), vigencia()], 'Gravar custo',
            (d) => buscarJson('/api/ajustes/custos', { ...d, alvo: `peca:${p.id}`, valor: centavos(d.valor) }), recarregar)))
      }))),
  )
}
