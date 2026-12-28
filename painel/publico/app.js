import * as base from './base.js'
import * as graficos from './graficos.js'

// Cada tela e o item do menu que fica marcado nela
const TELAS = { geral: 'geral', financeiro: 'financeiro', gastos: 'financeiro', fechar: 'financeiro', frete: 'frete', estatisticas: 'estatisticas', vendas: 'vendas', analytics: 'analytics', pedidos: 'pedidos', produtos: 'produtos', peca: 'produtos', conteudo: 'conteudo', post: 'conteudo', importar: 'importar', ajustes: 'ajustes' }
// Período e canal acompanham a pessoa de uma tela para a outra
const COMUNS = ['de', 'ate', 'canal']
const COM_PERIODO = ['geral', 'financeiro', 'frete', 'vendas', 'estatisticas', 'analytics', 'pedidos', 'produtos', 'peca', 'conteudo']
const area = document.querySelector('#tela')
const menu = document.querySelector('dialog.menu')
let visita = 0
let comuns = new URLSearchParams()

function endereco() {
  const [nome, consulta] = location.hash.slice(1).split('?')
  return { nome: Object.hasOwn(TELAS, nome) ? nome : 'geral', parametros: new URLSearchParams(consulta) }
}
/** Endereço de outra tela, com o período e o canal atuais. Valor vazio tira o filtro. */
function para(nome, novos = {}) {
  const parametros = new URLSearchParams(COM_PERIODO.includes(nome) ? comuns : {})
  for (const [chave, valor] of Object.entries(novos)) if (valor) parametros.set(chave, valor)
  else parametros.delete(chave)
  return `#${nome}${String(parametros) && `?${parametros}`}`
}

async function abrir(focar) {
  const esta = ++visita
  const { nome, parametros } = endereco()
  if (COM_PERIODO.includes(nome)) comuns = new URLSearchParams([...parametros].filter(([chave]) => COMUNS.includes(chave)))
  for (const link of document.querySelectorAll('[data-tela]')) {
    link.setAttribute('href', para(link.dataset.tela))
    if (link.dataset.tela === TELAS[nome]) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  const rascunho = document.createDocumentFragment()
  const montar = async () => {
    const tela = await import(`./telas/${nome}.js`)
    await tela.montar(rascunho, {
      ...base, ...graficos, parametros, para,
      ir: (novos) => { location.hash = `${nome}${String(novos) && `?${novos}`}` },
      recarregar: () => abrir(false),
      avisar,
    })
  }
  area.setAttribute('aria-busy', 'true')
  try {
    await montar()
  } catch (erro) {
    // Instalado no celular, o painel não tem o botão de recarregar do navegador
    const [acao, rotulo] = erro.venceu ? [() => location.reload(), 'Entrar de novo'] : [() => abrir(true), 'Tentar de novo']
    rascunho.replaceChildren(base.criar('h1', {}, 'Não abriu'), base.aviso('ruim', erro.message, base.criar('button', { class: 'btn', type: 'button', onclick: acao }, rotulo)))
  }
  // A pessoa já foi para outra tela enquanto esta carregava
  if (esta !== visita) return
  const foco = focoDoFiltro()
  area.replaceChildren(rascunho)
  area.removeAttribute('aria-busy')
  document.title = `${area.querySelector('h1')?.textContent ?? 'Painel'} | Painel NBG`
  if (focar) { area.focus({ preventScroll: true }); scrollTo(0, 0) } else if (foco) area.querySelector(foco)?.focus()
}

/** A tela é refeita quando o filtro muda; diz qual controle estava em uso, para devolver o foco. */
function focoDoFiltro() {
  const atual = document.activeElement
  if (atual?.closest('.atalhos')) return '.atalhos [aria-current]'
  if (!atual?.closest('.filtros')) return null
  return atual.name && !atual.closest('.filtro-painel') ? `.filtros [name="${atual.name}"]` : '.filtros summary'
}

/** Mensagem que continua na tela depois de gravar, com a opção de desfazer. */
let some
function avisar(texto, desfazer) {
  const lugar = document.querySelector('.recado')
  const fechar = () => { clearTimeout(some); lugar.replaceChildren() }
  fechar()
  lugar.append(base.criar('p', {}, texto), base.criar('button', { type: 'button', async onclick() {
    this.disabled = true
    try { await desfazer(); fechar(); await abrir(false) } catch (erro) { avisar(erro.message, desfazer) }
  } }, 'Desfazer'), base.criar('button', { type: 'button', 'aria-label': 'Fechar aviso', 'data-icone': 'close', onclick: fechar }))
  some = setTimeout(fechar, 15_000)
}

async function mostrarLeitura() {
  const { ultimaOk } = await base.buscarJson('/api/leitura')
  for (const lugar of document.querySelectorAll('.lido')) {
    lugar.textContent = ultimaOk ? `Lido ${base.horaCurta(ultimaOk)}` : ''
    lugar.hidden = !ultimaOk
  }
}

document.querySelector('.barra-inferior button').addEventListener('click', () => menu.showModal())
menu.addEventListener('click', (e) => { if (e.target === menu || e.target.closest('a')) menu.close() })
// Clicar fora ou apertar Esc fecha o período aberto
const fechar = (menos) => document.querySelectorAll('details.filtro[open]').forEach((d) => { if (d !== menos) d.open = false })
addEventListener('click', (e) => fechar(e.target.closest?.('details.filtro')))
addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar() })

let anterior = endereco().nome
addEventListener('hashchange', () => {
  // Trocar de filtro não tira o foco do filtro
  const { nome } = endereco()
  abrir(nome !== anterior)
  anterior = nome
})
abrir(false)
// Sem a hora da leitura a tela continua útil
const atualizar = () => mostrarLeitura().catch(() => {})
atualizar()
setInterval(atualizar, 5 * 60_000)
