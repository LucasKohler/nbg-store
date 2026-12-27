// Tudo que vem da loja ou das redes entra como texto, nunca como HTML.
export function criar(tag, atributos = {}, ...filhos) {
  const no = tag === 'svg' || criar.svg.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag)
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue
    // A proteção da página recusa style="...", mas aceita a propriedade
    if (nome === 'estilo') for (const [regra, v] of Object.entries(valor)) no.style.setProperty(regra, v)
    else if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor)
    else no.setAttribute(nome, valor === true ? '' : valor)
  }
  return por(no, filhos)
}
/** Põe os filhos no lugar e pula o que não aparece desta vez (`condição && parte`). */
export function por(no, ...filhos) {
  no.append(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false && f !== ''))
  return no
}
criar.svg = new Set(['g', 'line', 'path', 'circle', 'rect', 'text'])

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const inteiros = new Intl.NumberFormat('pt-BR')
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const SEM_DADO = 'sem dado'
const ou = (valor, formatar) => (valor === null || valor === undefined ? SEM_DADO : formatar(valor))
export const dinheiro = (centavos) => ou(centavos, (v) => reais.format(v / 100))
export const numero = (valor) => ou(valor, (v) => inteiros.format(v))
export const ganho = (valor) => ou(valor, (v) => (v > 0 ? '+' : '') + inteiros.format(v))
export const margem = (valor) => ou(valor, (v) => porcento.format(v))
export const taxa = (centesimos) => `${(centesimos / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
export const data = (valor) => (/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '') ? valor.split('-').reverse().join('/')
  : ou(valor, (v) => new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })))
export const hora = (valor) => ou(valor, (v) => new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }))
/** "às 21h45", ou "em 23/12 às 21h45" se não foi hoje. */
export function horaCurta(valor) {
  const dia = (d) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })
  const relogio = new Date(valor).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).replace(':', 'h')
  return `${dia(valor) === dia(Date.now()) ? '' : `em ${dia(valor)} `}às ${relogio}`
}
export const diaCurto = (dia) => ou(dia, (d) => (d.length > 10 ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) : `${d.slice(8)}/${d.slice(5, 7)}`))
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeDoMes = (mes) => MESES[Number(mes.slice(5, 7)) - 1]
export const mesAno = (mes) => `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`
/** Opções de mês, do mais novo ao mais antigo: 12 para trás e `frente` para a frente. */
export function opcoesDeMes(hoje, escolhido, frente = 0) {
  const total = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1
  const lista = Array.from({ length: 13 + frente }, (_, i) => total + frente - i).map((t) => `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`)
  return Object.fromEntries((lista.includes(escolhido) ? lista : [...lista, escolhido].sort().reverse()).map((m) => [m, mesAno(m)]))
}
/** "1 a 24 de dezembro", "24 de dezembro", "20/11 a 24/12" ou, de um ano para outro, "26/12/2025 a 25/12/2026". */
export function nomeDoPeriodo({ de, ate }) {
  const dia = (d) => Number(d.slice(8))
  if (de === ate) return `${dia(de)} de ${nomeDoMes(de)}`
  if (de.slice(0, 4) !== ate.slice(0, 4)) return `${data(de)} a ${data(ate)}`
  return de.slice(0, 7) === ate.slice(0, 7) ? `${dia(de)} a ${dia(ate)} de ${nomeDoMes(de)}` : `${diaCurto(de)} a ${diaCurto(ate)}`
}
export const plural = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`
export const sinal = (valor) => (valor < 0 ? 'negativo' : null)

/** "1.234,50" ou "1234.5" para 123450. Texto que não é valor vira null, e o servidor recusa. */
export function lerDecimal(texto) {
  const limpo = texto.trim().replace(/^R\$\s*/, '').replace(/\s*%$/, '')
  const partes = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo) ?? /^(\d+)\.(\d{1,2})$/.exec(limpo)
  return partes ? Number(partes[1].replaceAll('.', '')) * 100 + Number((partes[2] ?? '').padEnd(2, '0')) : null
}
export const lerInteiro = (texto) => (/^(\d+|\d{1,3}(\.\d{3})+)$/.test(texto.trim()) ? Number(texto.replaceAll('.', '')) : null)

export const MOTIVOS = {
  tipo: 'tipo da peça', custo: 'custo da peça', embalagem: 'custo da embalagem', imposto: 'alíquota do imposto',
  taxa: 'taxa de pagamento', frete: 'custo do envio', frete_cliente: 'frete pago pelo cliente', estorno: 'valor do estorno',
}
export const REDES = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok' }
export const REGRAS = { pix: 'Pix', boleto: 'Boleto', debito: 'Débito', outro: 'Outra forma', ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`cartao_${i + 1}x`, `Cartão ${i + 1}x`])) }
export const SITUACOES = { pago: 'Pago', enviado: 'Enviado', cancelado: 'Cancelado', devolvido: 'Devolvido' }
export const CANAIS = { site: 'Site', shopee: 'Shopee', tiktok_shop: 'TikTok Shop' }
export const ESTADOS = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
}
export const PLATAFORMAS = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', shopee: 'Shopee', outra: 'Outra' }
export const TIPOS = { tradicional: 'Tradicional', samurai: 'Samurai', oversized: 'Oversized', moletom: 'Moletom', short: 'Short', outro: 'Outro' }

const TAMANHOS = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'EG', 'XGG', 'EGG', 'G1', 'G2', 'G3', 'G4', 'G5']
/** Do menor para o maior, com o que não é tamanho no fim. */
export const lugarDoTamanho = (t) => (TAMANHOS.includes(t) ? TAMANHOS.indexOf(t) : TAMANHOS.length)

export async function buscarJson(caminho, corpo) {
  let resposta
  try {
    resposta = await fetch(caminho, {
      // Login vencido vira um desvio para a tela de entrada, que o navegador não pode seguir daqui
      redirect: 'manual',
      ...(corpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }),
    })
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.')
  }
  if (resposta.type === 'opaqueredirect' || resposta.status === 403) throw Object.assign(new Error('Sua entrada venceu. Entre de novo para continuar.'), { venceu: true })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw Object.assign(new Error(dados.mensagem ?? 'Algo falhou. Tente de novo.'), { campo: dados.campo })
  return dados
}

/** Tabela que vira cartões no celular. `colunas`: [título, é número?]. */
export function tabela(legenda, colunas, linhas, rodape) {
  const celula = (valor, i) => criar(i ? 'td' : 'th', { class: colunas[i][1] && 'numero', scope: i ? null : 'row', 'data-rotulo': i ? colunas[i][0] : null }, valor)
  return criar('div', { class: 'rolagem', role: 'region', 'aria-label': legenda, tabindex: 0 }, criar('table', { class: colunas.length > 2 && 'vira-cartao' },
    criar('thead', {}, criar('tr', {}, colunas.map(([titulo, ehNumero]) => criar('th', { class: ehNumero && 'numero', scope: 'col' }, titulo)))),
    criar('tbody', {}, linhas.map((linha) => (linha instanceof Node ? linha : criar('tr', {}, linha.map(celula))))),
    rodape && criar('tfoot', {}, criar('tr', {}, rodape.map(celula)))))
}

/** Foto da peça, ou um espaço do mesmo tamanho. */
export const miniatura = ({ foto, nome }) => (foto ? criar('img', { class: 'miniatura', src: foto, alt: nome, width: 48, height: 48, loading: 'lazy' }) : criar('span', { class: 'miniatura', 'aria-hidden': 'true' }))
export const icone = (nome) => criar('span', { class: 'icone', 'data-icone': nome, 'aria-hidden': 'true' })
export const etiqueta = (texto) => criar('span', { class: 'etiqueta' }, texto)
const ICONES = { bom: 'check_circle', atencao: 'warning', ruim: 'error' }
/** Situação sempre com ícone e palavra, nunca só pela cor. */
export const status = (tipo, texto) => criar('span', { class: `status ${tipo}`, 'data-icone': ICONES[tipo] }, texto)
export const aviso = (tipo, texto, ...acoes) => criar('div', { class: `aviso ${tipo}`, role: tipo === 'ruim' ? 'alert' : null }, criar('p', {}, texto), acoes)
export const vazio = (texto) => criar('p', { class: 'vazio' }, texto)

export function cartao(titulo, { lado, classe = '' } = {}, ...filhos) {
  return criar('section', { class: `cartao ${classe}` }, criar('div', { class: 'cartao-topo' }, criar('h2', {}, titulo), lado && criar('span', { class: 'apagado' }, lado)), filhos)
}

/** Quanto mudou contra o período anterior. Em custo, subir não é bom. */
export function variacao(atual, antes, { custo = false, cor = true } = {}) {
  // Custo negativo é sobra: não dá para dizer quantos por cento ele mudou
  if (!antes || atual === null || antes < 0 || (custo && atual < 0)) return null
  const parte = atual / antes - 1
  const texto = `${parte > 0 ? '+' : ''}${Math.round(parte * 100)}%`
  const tipo = !cor || Math.abs(parte) < 0.005 ? '' : (parte > 0) === !custo ? 'bom' : 'atencao'
  return criar('span', { class: `variacao ${tipo}`, 'data-icone': Math.abs(parte) < 0.005 ? 'trending_flat' : parte > 0 ? 'trending_up' : 'trending_down' }, texto)
}

/** Lista de barras: [rótulo, texto do valor, valor, classe da cor]. */
export function barras(linhas) {
  const maior = Math.max(1, ...linhas.map((l) => l[2] ?? 0))
  return criar('ul', { class: 'barras' }, linhas.map(([rotulo, texto, valor, cor]) => criar('li', {},
    criar('div', { class: 'entre' }, criar('span', { class: cor && `ponto-cor ${cor}` }, rotulo), criar('strong', {}, texto)),
    criar('div', { class: 'trilha' }, criar('div', { class: `cheio ${cor ?? ''}`, estilo: { width: `${Math.max(0, (valor ?? 0) / maior) * 100}%` } })))))
}

/** Lucro de um grupo de pedidos. Com todos incompletos, não há o que somar. */
export const lucroDe = (p) => (p.pedidos && p.incompletos.total === p.pedidos ? null : p.lucro)

/** Uma faixa dividida em partes, com a legenda embaixo: [{ rotulo, valor, classe, nota, soNaLegenda }]. */
export function proporcao(rotulo, partes) {
  const visiveis = partes.filter((p) => p.valor > 0 && !p.soNaLegenda)
  const total = visiveis.reduce((s, p) => s + p.valor, 0)
  return criar('div', { class: 'proporcao' },
    criar('div', { class: 'faixa', role: 'img', 'aria-label': `${rotulo}: ${visiveis.map((p) => `${p.rotulo} ${dinheiro(p.valor)}`).join(', ')}` },
      visiveis.map((p) => criar('span', { class: `fatia ${p.classe}`, estilo: { 'flex-grow': p.valor } }, p.valor / total > 0.14 && criar('span', {}, dinheiro(p.valor))))),
    criar('dl', { class: 'legenda-valores' }, partes.filter((p) => p.valor).map((p) => criar('div', {}, criar('dt', { class: p.classe && `ponto-cor ${p.classe}` }, p.rotulo), criar('dd', {}, dinheiro(p.valor), p.nota && etiqueta(p.nota))))))
}
/** "24 de 31 dias", quando o período não cobre o mês inteiro. */
export const diasDosGastos = (gastos) => gastos.dias < gastos.diasDosMeses && `${gastos.dias} de ${gastos.diasDosMeses} dias`
/** O que dizer quando a conta de hoje de um mês fechado já não é a guardada. */
export function mudouDepois(guardado, { lucroFinal }) {
  if (lucroFinal === null) return 'Este mês mudou depois de fechado, e hoje falta dado para refazer o lucro final.'
  if (lucroFinal === guardado) return 'Este mês mudou depois de fechado. O lucro final continua igual, mas alguma linha da conta é outra.'
  return `Este mês mudou depois de fechado. Hoje a conta daria ${dinheiro(lucroFinal)}, ${dinheiro(Math.abs(lucroFinal - guardado))} a ${lucroFinal > guardado ? 'mais' : 'menos'}.`
}
/** Aviso das telas de um mês fechado que mudou, com o caminho para reabrir. */
export const avisoDeFechado = ({ lucroFinal, fechamento }, href) => (fechamento?.diferenca
  ? aviso('atencao', mudouDepois(lucroFinal, fechamento.diferenca), criar('a', { class: 'btn', href }, 'Ver fechamento')) : null)
/** O que a loja pagou de frete: o custo do envio menos o que o cliente pagou. Negativo quer dizer que sobrou. */
export const freteDaLoja = (conta) => -(conta.freteLoja + conta.freteCliente) || 0
/** Quem pagou o frete, para a faixa. Se o cliente pagou mais que o envio, a sobra vai para a legenda. */
export const partesDoFrete = (total, cliente) => [
  { rotulo: 'Cliente pagou', valor: cliente, classe: 'do-cliente' }, { rotulo: 'Loja pagou', valor: Math.max(0, total - cliente), classe: 'da-loja' },
  { rotulo: 'Sobrou do frete', valor: Math.max(0, cliente - total), soNaLegenda: true },
]
/** Para onde foi o que entrou. `conta` vem do servidor, e as linhas dela somam o lucro. `gastos` só existe com lucro final. */
export const partesDaConta = (conta, lucro, taxasEstimadas, gastos) => [
  { rotulo: 'Custo das peças', valor: -conta.custo, classe: 'custo-1' },
  { rotulo: 'Frete da loja', valor: Math.max(0, freteDaLoja(conta)), classe: 'custo-2' },
  { rotulo: 'Taxas', valor: -conta.taxas, classe: 'custo-3', nota: taxasEstimadas > 0 && 'parte estimada' },
  { rotulo: 'Imposto', valor: -conta.imposto, classe: 'custo-4', nota: 'estimado' },
  { rotulo: 'Embalagem', valor: -conta.embalagem, classe: 'custo-5' },
  { rotulo: 'Estornos', valor: -conta.estorno, classe: 'custo-6' },
  ...(gastos ? [{ rotulo: 'Anúncios', valor: gastos.totalAnuncios, classe: 'fora-1' }, { rotulo: 'Gastos fixos', valor: gastos.totalFixos, classe: 'fora-2', nota: diasDosGastos(gastos) }] : []),
  { rotulo: lucro < 0 ? 'Faltou' : 'Sobrou', valor: lucro, classe: 'sobrou' },
]

/** O que a tela ainda não mostra e o que falta para mostrar: [o quê, como]. */
export const faltaConectar = (linhas) => cartao('Ainda sem dado', { lado: 'nada aqui é estimado' }, criar('ul', { class: 'lista' }, linhas.map(([o, como]) => criar('li', {}, criar('strong', {}, o), criar('span', { class: 'apagado' }, como)))))

/** Atalhos que filtram a tela: [rótulo, endereço, está ativo?, contagem]. */
export const atalhos = (rotulo, itens) => criar('div', { class: 'atalhos', role: 'group', 'aria-label': rotulo }, itens.map(([texto, href, ativo, total]) => criar('a', { href, 'aria-current': ativo && 'true' }, texto, total !== undefined && criar('span', { class: 'conta' }, numero(total)))))

export function cabecalho(titulo, ...lado) {
  return criar('header', { class: 'cabecalho' }, criar('h1', {}, titulo), lado)
}

/** "25/12/2026" para "2026-12-25". Texto que não é data segue como está, e o servidor aponta o campo. */
export function lerDia(texto) {
  const [, dia, mes, ano] = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(texto.trim()) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(texto.trim()) ?? []
  return dia ? `${ano.padStart(4, '20')}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}` : texto.trim()
}
const diaExiste = (dia) => { const d = new Date(`${dia}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dia }
/** Os valores de um formulário, com as datas no formato do servidor. */
const valoresDe = (form) => Object.fromEntries([...new FormData(form)].map(([nome, valor]) => [nome, form.elements[nome].dataset?.dia === undefined ? valor : lerDia(valor)]))

/** Data em dia/mês/ano. O campo de data do navegador segue o idioma dele, e aqui só empresta o calendário. */
function campoDeDia(rotulo, nome, { value, min, max, class: classe }) {
  const calendario = criar('input', { type: 'date', class: 'calendario', tabindex: -1, 'aria-hidden': 'true', min, max, onchange() { if (this.value) texto.value = data(this.value) } })
  const texto = criar('input', {
    name: nome, 'aria-label': rotulo, 'data-dia': true, autocomplete: 'off', inputmode: 'numeric', placeholder: 'dd/mm/aaaa', maxlength: 10, value: value && data(value),
    oninput(e) {
      if (e.inputType !== 'insertText') return
      const limpo = this.value.replace(/\/{2,}/g, '/')
      this.value = /^(\d{2}|\d{1,2}\/\d{2})$/.test(limpo) ? `${limpo}/` : limpo
    },
  })
  const abrir = (e) => {
    e.preventDefault()
    const dia = lerDia(texto.value)
    calendario.value = diaExiste(dia) ? dia : ''
    calendario.showPicker()
  }
  return criar('label', { class: classe }, rotulo, criar('span', { class: 'com-calendario' }, texto, calendario, criar('button', { type: 'button', 'data-icone': 'calendar_today', 'aria-label': `Abrir calendário: ${rotulo}`, onclick: abrir })))
}

export function campo(rotulo, nome, atributos = {}, opcoes) {
  if (atributos.type === 'date') return campoDeDia(rotulo, nome, atributos)
  const controle = opcoes
    ? criar('select', { name: nome, ...atributos }, Object.entries(opcoes).map(([valor, texto]) => criar('option', { value: valor }, texto)))
    : criar('input', { name: nome, autocomplete: 'off', ...atributos })
  return criar('label', { class: atributos.class }, rotulo, controle)
}

/** Formulário que envia, mostra o campo com erro e só limpa quando grava. */
export function formulario(campos, botao, enviar, aoGravar, secundario = false) {
  const mensagem = criar('p', { class: 'mensagem', role: 'status' })
  const acao = criar('button', { class: `btn ${secundario ? '' : 'principal'}`, type: 'submit' }, botao)
  return criar('form', {
    novalidate: true,
    async onsubmit(evento) {
      evento.preventDefault()
      const form = evento.currentTarget
      for (const c of form.elements) c.removeAttribute('aria-invalid')
      mensagem.textContent = ''
      mensagem.className = 'mensagem'
      acao.disabled = true
      try {
        await enviar(valoresDe(form))
        mensagem.textContent = 'Gravado.'
        mensagem.classList.add('positivo')
        await aoGravar?.()
      } catch (erro) {
        mensagem.textContent = erro.message
        mensagem.classList.add('negativo')
        const errado = erro.campo && form.elements[erro.campo]
        if (errado) { errado.setAttribute('aria-invalid', 'true'); errado.focus() }
      } finally {
        acao.disabled = false
      }
    },
  }, campos, acao, mensagem)
}

/** Filtros guardados no endereço, para voltar e recarregar sem perder a consulta. */
export function filtros(parametros, campos, mudar) {
  const form = criar('form', { class: 'filtros', onsubmit: (e) => e.preventDefault() }, campos)
  for (const c of form.elements) if (c.name && parametros.has(c.name)) c.value = parametros.get(c.name)
  form.addEventListener('change', () => mudar(new URLSearchParams([...new FormData(form)].filter(([, valor]) => valor))))
  return form
}

const somar = (dia, dias) => new Date(Date.parse(`${dia}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
export const hojeAqui = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)

/** Período e canal, iguais em todas as telas. `outros` são campos só da tela. */
export function filtroDePeriodo(parametros, ir, { canal = true, outros = [], anterior } = {}) {
  const hoje = hojeAqui()
  const mes = `${hoje.slice(0, 8)}01`
  const fimPassado = somar(mes, -1)
  const amanha = somar(hoje, 1)
  const PRONTOS = [['Hoje', hoje, hoje], ['7 dias', somar(hoje, -6), hoje], ['30 dias', somar(hoje, -29), hoje], ['Este mês', mes, hoje], ['Mês passado', `${fimPassado.slice(0, 8)}01`, fimPassado],
    ['Este ano', `${hoje.slice(0, 4)}-01-01`, hoje], ['12 meses', new Date(Date.UTC(amanha.slice(0, 4) - 1, amanha.slice(5, 7) - 1, amanha.slice(8))).toISOString().slice(0, 10), hoje]]
  const atual = { de: parametros.get('de') || mes, ate: parametros.get('ate') || hoje }
  const mudar = (novos) => {
    const p = new URLSearchParams(parametros)
    for (const [chave, valor] of Object.entries({ pagina: '', ...novos })) if (valor) p.set(chave, valor); else p.delete(chave)
    ir(p)
  }
  const datas = criar('form', { class: 'datas', onsubmit(e) {
    e.preventDefault()
    const { de, ate } = e.currentTarget.elements
    const novos = valoresDe(e.currentTarget)
    const errado = novos.de && !diaExiste(novos.de) ? de : novos.ate && (!diaExiste(novos.ate) || novos.ate < novos.de) ? ate : null
    for (const c of [de, ate]) if (c === errado) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid')
    if (errado) errado.focus(); else mudar(novos)
  } },
    campo('De', 'de', { type: 'date', value: atual.de }), campo('Até', 'ate', { type: 'date', value: atual.ate }), criar('button', { class: 'btn', type: 'submit' }, 'Ver período'))
  const escolhas = [canal && campo('Canal', 'canal', { class: 'so-controle' }, { '': 'Todos os canais', ...CANAIS }), ...outros].filter(Boolean)
  for (const e of escolhas) {
    const controle = e.querySelector('[name]')
    controle.value = parametros.get(controle.name) ?? ''
    controle.addEventListener('change', () => mudar({ [controle.name]: controle.value }))
  }
  return criar('div', { class: 'filtros' },
    anterior && criar('span', { class: 'apagado' }, anterior),
    criar('details', { class: 'filtro' }, criar('summary', { 'data-icone': 'calendar_today' }, nomeDoPeriodo(atual)),
      criar('div', { class: 'filtro-painel' }, criar('div', { class: 'prontos' }, PRONTOS.map(([nome, de, ate]) => criar('button', {
        class: 'btn', type: 'button', 'aria-pressed': String(de === atual.de && ate === atual.ate), onclick: () => mudar({ de, ate }),
      }, nome))), datas)),
    escolhas)
}
/** Diz com o que o período está sendo comparado. */
export const comparacao = (antes) => (antes ? `Comparado com ${nomeDoPeriodo(antes)}` : 'Sem período anterior para comparar')
