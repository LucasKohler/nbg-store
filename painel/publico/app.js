import * as base from './base.js'

const TELAS = ['hoje', 'pedidos', 'produtos', 'conteudo', 'ajustes', 'importar']
const area = document.querySelector('#tela')
let visita = 0

function endereco() {
  const [nome, consulta] = location.hash.slice(1).split('?')
  return { nome: TELAS.includes(nome) ? nome : 'hoje', parametros: new URLSearchParams(consulta) }
}

async function abrir(focar) {
  const esta = ++visita
  const { nome, parametros } = endereco()
  for (const link of document.querySelectorAll('nav a')) {
    // Importar não cabe no menu do celular: entra por Ajustes
    if (link.hash === `#${nome === 'importar' ? 'ajustes' : nome}`) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  const rascunho = document.createDocumentFragment()
  const montar = async () => {
    const tela = await import(`./telas/${nome}.js`)
    await tela.montar(rascunho, {
      ...base, parametros,
      ir: (novos) => { location.hash = `${nome}${String(novos) && `?${novos}`}` },
      recarregar: () => abrir(false),
    })
  }
  area.setAttribute('aria-busy', 'true')
  try {
    await montar()
  } catch (erro) {
    rascunho.replaceChildren(base.criar('h1', {}, 'Não abriu'), base.criar('p', { class: 'aviso erro', role: 'alert' }, erro.message))
  }
  // A pessoa já foi para outra tela enquanto esta carregava
  if (esta !== visita) return
  const filtro = document.activeElement?.closest('.filtros') && document.activeElement.name
  area.replaceChildren(rascunho)
  area.removeAttribute('aria-busy')
  document.title = `${area.querySelector('h1')?.textContent ?? 'Painel'} | Painel NBG`
  if (focar) area.focus()
  else if (filtro) area.querySelector(`.filtros [name="${filtro}"]`)?.focus()
}

let anterior = endereco().nome
addEventListener('hashchange', () => {
  // Trocar de filtro não tira o foco do filtro
  const { nome } = endereco()
  abrir(nome !== anterior)
  anterior = nome
})
abrir(false)
