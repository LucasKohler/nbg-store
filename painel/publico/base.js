// Tudo que vem da loja ou das redes entra como texto, nunca como HTML.
export function criar(tag, atributos = {}, ...filhos) {
  const no = tag === 'svg' || criar.svg.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag)
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor)
    else no.setAttribute(nome, valor === true ? '' : valor)
  }
  no.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false))
  return no
}
criar.svg = new Set(['g', 'line', 'path', 'circle', 'rect', 'text', 'title'])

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
export const sinal = (valor) => (valor < 0 ? 'negativo' : null)

/** "1.234,50" ou "1234.5" para 123450. Texto que não é valor vira null, e o servidor recusa. */
export function lerDecimal(texto) {
  const limpo = texto.trim().replace(/^R\$\s*/, '').replace(/\s*%$/, '')
  const partes = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo) ?? /^(\d+)\.(\d{1,2})$/.exec(limpo)
  return partes ? Number(partes[1].replaceAll('.', '')) * 100 + Number((partes[2] ?? '').padEnd(2, '0')) : null
}
export const lerInteiro = (texto) => (/^(\d+|\d{1,3}(\.\d{3})+)$/.test(texto.trim()) ? Number(texto.replaceAll('.', '')) : null)

export const MOTIVOS = {
  tipo: 'peça sem tipo', custo: 'custo da peça', embalagem: 'custo da embalagem', imposto: 'alíquota do imposto',
  taxa: 'taxa de pagamento', frete: 'frete pago pela loja', frete_cliente: 'frete pago pelo cliente', estorno: 'valor do estorno',
}
export const SITUACOES = { pago: 'Pago', enviado: 'Enviado', cancelado: 'Cancelado', devolvido: 'Devolvido' }
export const CANAIS = { site: 'Site', shopee: 'Shopee', tiktok_shop: 'TikTok Shop' }
export const TIPOS = { tradicional: 'Tradicional', samurai: 'Samurai', oversized: 'Oversized', outro: 'Outro' }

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
  if (resposta.type === 'opaqueredirect' || resposta.status === 403) throw new Error('Sua entrada venceu. Recarregue a página para entrar de novo.')
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw Object.assign(new Error(dados.mensagem ?? 'Algo falhou. Tente de novo.'), { campo: dados.campo })
  return dados
}

/** Tabela dentro da própria área de rolagem. `colunas`: [título, é número?]. */
export function tabela(legenda, colunas, linhas, rodape) {
  const celula = (valor, i) => criar(i ? 'td' : 'th', { class: colunas[i][1] && 'numero', scope: i ? null : 'row' }, valor)
  return criar('div', { class: 'rolagem', role: 'region', 'aria-label': legenda, tabindex: 0 }, criar('table', {},
    criar('thead', {}, criar('tr', {}, colunas.map(([titulo, ehNumero]) => criar('th', { class: ehNumero && 'numero', scope: 'col' }, titulo)))),
    criar('tbody', {}, linhas.map((linha) => criar('tr', {}, linha.map(celula)))),
    rodape && criar('tfoot', {}, criar('tr', {}, rodape.map(celula)))))
}

export function campo(rotulo, nome, atributos = {}, opcoes) {
  const controle = opcoes
    ? criar('select', { name: nome, ...atributos }, Object.entries(opcoes).map(([valor, texto]) => criar('option', { value: valor }, texto)))
    : criar('input', { name: nome, autocomplete: 'off', ...atributos })
  return criar('label', { class: atributos.class }, rotulo, controle)
}

/** Formulário que envia, mostra o campo com erro e só limpa quando grava. */
export function formulario(campos, botao, enviar, aoGravar) {
  const mensagem = criar('p', { class: 'mensagem', role: 'status' })
  const acao = criar('button', { class: 'principal', type: 'submit' }, botao)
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
        await enviar(Object.fromEntries(new FormData(form)))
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
export const camposDePeriodo = () => [campo('De', 'de', { type: 'date' }), campo('Até', 'ate', { type: 'date' })]
