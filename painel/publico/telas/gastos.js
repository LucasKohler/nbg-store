/** Doze meses para trás e um para a frente, do mais novo ao mais antigo. */
function mesesPara(hoje, escolhido) {
  const total = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1
  const lista = Array.from({ length: 14 }, (_, i) => total + 1 - i).map((t) => `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`)
  return lista.includes(escolhido) ? lista : [...lista, escolhido].sort().reverse()
}

export async function montar(area, k) {
  const { criar, por, buscarJson, parametros, ir, para, cabecalho, campo, formulario, tabela, cartao, aviso, vazio, avisar, recarregar, lerDecimal, dinheiro, nomeDoMes, diaCurto, data, plural, PLATAFORMAS } = k
  const mesPedido = parametros.get('mes')
  const g = await buscarJson(`/api/gastos${mesPedido ? `?mes=${encodeURIComponent(mesPedido)}` : ''}`)
  const mesAno = (mes) => `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`
  const opcoes = Object.fromEntries(mesesPara(g.hoje, g.mes).map((m) => [m, mesAno(m)]))
  const total = (linhas) => linhas.reduce((s, l) => s + l.valor, 0)
  // Valor ilegível segue como texto, e o servidor aponta o campo
  const centavos = (texto) => lerDecimal(texto) ?? ''

  const escolha = campo('Mês', 'mes', {}, opcoes)
  escolha.querySelector('select').value = g.mes
  escolha.addEventListener('change', (e) => ir(new URLSearchParams({ mes: e.target.value })))
  const desde = campo('A partir de', 'mes', {}, opcoes)
  desde.querySelector('select').value = g.mes
  const gravarFixo = formulario([campo('Nome', 'nome', { maxlength: 60, placeholder: 'Plano da loja' }), campo('Valor por mês (R$)', 'valor', { inputmode: 'decimal' }), desde],
    'Gravar gasto fixo', (d) => buscarJson('/api/gastos/fixos', { ...d, valor: centavos(d.valor) }), recarregar)
  const trocar = (f) => {
    gravarFixo.elements.nome.value = f.nome
    gravarFixo.elements.valor.value = (f.valor / 100).toFixed(2).replace('.', ',')
    gravarFixo.elements.valor.focus()
    gravarFixo.elements.valor.select()
  }

  const ultimoDia = new Date(Date.UTC(Number(g.mes.slice(0, 4)), Number(g.mes.slice(5, 7)), 0)).toISOString().slice(0, 10)
  const futuro = `${g.mes}-01` > g.hoje
  const ate = ultimoDia < g.hoje ? ultimoDia : g.hoje
  const marcar = (id, apagado) => buscarJson(`/api/gastos/anuncios/${id}`, { apagado })
  const apagar = async (botao, a) => {
    botao.disabled = true
    try {
      await marcar(a.id, true)
      await recarregar()
      avisar('Lançamento apagado.', () => marcar(a.id, false))
    } catch (erro) {
      botao.disabled = false
      // `area` já foi para a página: o aviso entra no cartão que está na tela
      const lugar = botao.closest('.cartao')
      lugar.querySelector('.aviso')?.remove()
      por(lugar, aviso('ruim', erro.message))
    }
  }

  const topo = cabecalho('Gastos', criar('div', { class: 'filtros' }, escolha))
  topo.prepend(criar('a', { class: 'btn', href: para('financeiro'), 'data-icone': 'arrow_back' }, 'Financeiro'))
  por(area, topo,
    criar('p', { class: 'apagado' }, 'Coloque aqui só o que é da loja inteira. Custo das peças, frete, taxas de pagamento e imposto sobre as vendas já estão na conta de cada pedido.'),
    cartao('Gastos fixos', { lado: 'todo mês, até você trocar' },
      g.fixos.length ? tabela('Gastos fixos', [['Gasto'], ['Valor por mês', true], ['Vale desde'], ['Quem'], ['Ação']],
        g.fixos.map((f) => [f.nome, dinheiro(f.valor), mesAno(f.valeDesde), f.criadoPor, criar('button', { class: 'btn', type: 'button', 'aria-label': `Trocar valor de ${f.nome}`, onclick: () => trocar(f) }, 'Trocar valor')]),
        ['Total', dinheiro(total(g.fixos)), '', '', '']) : vazio(`Nenhum gasto fixo em ${nomeDoMes(g.mes)}.`),
      gravarFixo,
      criar('p', { class: 'apagado' }, 'Para trocar um valor, grave de novo com o mesmo nome. Para encerrar, grave zero a partir do mês em que ele acabou.'),
      g.historico.length > 0 && criar('details', {}, criar('summary', {}, `Histórico (${g.historico.length})`), tabela('Histórico dos gastos fixos', [['Gasto'], ['Valor por mês', true], ['Vale desde'], ['Gravado em'], ['Quem']],
        g.historico.map((h) => [h.nome, h.valor ? dinheiro(h.valor) : 'encerrado', mesAno(h.valeDesde), data(h.criadoEm), h.criadoPor])))),
    cartao('Anúncios', { lado: mesAno(g.mes) },
      g.anuncios.length ? tabela('Anúncios', [['Plataforma'], ['Dias'], ['Valor', true], ['Quem'], ['Ação']],
        g.anuncios.map((a) => {
          const dias = a.de === a.ate ? diaCurto(a.de) : `${diaCurto(a.de)} a ${diaCurto(a.ate)}`
          return [PLATAFORMAS[a.plataforma], dias, dinheiro(a.valor), a.criadoPor, criar('button', { class: 'btn', type: 'button', 'aria-label': `Apagar ${PLATAFORMAS[a.plataforma]}, ${dias}`, onclick: (e) => apagar(e.currentTarget, a) }, 'Apagar')]
        }), ['Total', plural(g.anuncios.length, 'lançamento', 'lançamentos'), dinheiro(total(g.anuncios)), '', '']) : vazio(`Nenhum anúncio lançado em ${nomeDoMes(g.mes)}.`),
      futuro ? criar('p', { class: 'apagado' }, 'Este mês ainda não começou. Lance o anúncio depois de gastar.') : formulario(
        [campo('Plataforma', 'plataforma', {}, PLATAFORMAS), campo('De', 'de', { type: 'date', value: `${g.mes}-01`, min: `${g.mes}-01`, max: ate }), campo('Até', 'ate', { type: 'date', value: ate, min: `${g.mes}-01`, max: ate }), campo('Valor gasto (R$)', 'valor', { inputmode: 'decimal' })],
        'Gravar anúncio', (d) => buscarJson('/api/gastos/anuncios', { ...d, valor: centavos(d.valor) }), recarregar, true),
      criar('p', { class: 'apagado' }, 'Copie o total gasto nesses dias do gerenciador de anúncios. O valor é dividido por igual entre os dias.')))
}
