// node tema/instalar.mjs <pasta do tema baixado>
// Põe a camada NBG sobre o Ipanema baixado pela CLI da Nuvemshop. Só mexe nessa pasta: não envia nada para a loja.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const CAMADA = join(dirname(fileURLToPath(import.meta.url)), 'camada')
const FONTES = 'https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@75..150,800..900&family=Hanken+Grotesk:wght@400;500;600;700;800&family=Space+Mono:wght@700&display=swap'
const SCHEMA = /\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/
// A regra da transição fica no HTML: no CSS externo o navegador às vezes a lê tarde demais.
const NO_HEAD = `  {# NBG #}
  <style>@view-transition{navigation:auto}</style>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="${FONTES}">
  <link rel="stylesheet" href="{{ 'css/nbg.css' | static_url }}">
  <script src="{{ 'js/nbg.js' | static_url }}" defer></script>
`
const numero = (id, label, valor) => ({ type: 'setting', setting_type: 'number', id, label, default: valor })
export const PAINEL = {
  name: 'NBG',
  settings: [
    numero('nbg_pix', 'Desconto no Pix (%)', 5),
    numero('nbg_parcelas', 'Parcelas sem juros', 3),
    numero('nbg_combo_min', 'Combo: a partir de quantas peças', 2),
    numero('nbg_combo_pct', 'Combo: desconto (%)', 10),
    numero('nbg_frete_perto', 'Frete grátis Sul/Sudeste a partir de (R$)', 250),
    numero('nbg_frete_longe', 'Frete grátis nas demais regiões a partir de (R$)', 350),
    { type: 'setting', setting_type: 'text', id: 'nbg_selo_card', label: 'Selo preto dos cards', default: 'Estampa A2' }
  ]
}
const REGIOES = [
  { arquivo: 'templates/layout/header.json', nosso: 'nbg-topo', troca: ['header', 'announcement-bar', 'navigation-bar'] },
  { arquivo: 'templates/layout/footer.json', nosso: 'nbg-rodape', troca: ['footer'] }
]
const PRECISA = ['layouts/layout.tpl', 'config/settings_schema.json', ...REGIOES.map((r) => r.arquivo)]

const listar = (pasta) => readdirSync(pasta, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(join(pasta, f)).isFile())
const padroes = (arquivo) => {
  const campos = JSON.parse(readFileSync(join(CAMADA, arquivo), 'utf8').match(SCHEMA)[1]).settings || []
  return Object.fromEntries(campos.filter((c) => c.id && c.default !== undefined).map((c) => [c.id, c.default]))
}
// Grava os padrões no JSON para a página não depender de o editor preenchê-los.
const preencher = (secoes) => {
  for (const s of Object.values(secoes)) {
    if (!s.type.startsWith('nbg-')) continue
    s.settings = { ...padroes(`sections/${s.type}.tpl`), ...s.settings }
    for (const b of Object.values(s.blocks || {})) b.settings = { ...padroes(`blocks/${b.type}.tpl`), ...b.settings }
  }
}

export function instalar(tema, { refazerPaginas = false } = {}) {
  const falta = PRECISA.filter((f) => !existsSync(join(tema, f)))
  if (falta.length) throw new Error(`Não parece um tema Ipanema com fork. Falta: ${falta.join(', ')}`)
  const ler = (f) => readFileSync(join(tema, f), 'utf8')
  const lerJson = (f) => { try { return JSON.parse(ler(f)) } catch (e) { throw new Error(`${f}: ${e.message}`) } }
  const mudancas = new Map()
  const json = (f, v) => mudancas.set(f, `${JSON.stringify(v, null, 2)}\n`)
  const mantidas = []

  // Tudo é calculado antes; só depois grava. Se algo não encaixa, o tema fica como estava.
  let layout = ler('layouts/layout.tpl')
  layout = layout.replace(/[ \t]*\{# NBG #\}[\s\S]*?nbg\.js[^\n]*\n/, '')
  if (!/<\/head>/i.test(layout)) throw new Error('layouts/layout.tpl não tem </head>')
  mudancas.set('layouts/layout.tpl', layout.replace(/[ \t]*<\/head>/i, (fim) => NO_HEAD + fim))

  const painel = lerJson('config/settings_schema.json')
  if (!Array.isArray(painel)) throw new Error('config/settings_schema.json não é uma lista de painéis')
  json('config/settings_schema.json', [...painel.filter((p) => p.name !== PAINEL.name), PAINEL])

  for (const { arquivo, nosso, troca } of REGIOES) {
    const regiao = lerJson(arquivo)
    const tipo = (id) => regiao.sections[id]?.type
    if (regiao.order.some((id) => tipo(id) === nosso)) continue
    const saem = regiao.order.filter((id) => troca.includes(tipo(id)))
    const lugar = saem.length ? regiao.order.indexOf(saem[0]) : 0
    regiao.order.splice(lugar, 0, nosso)
    regiao.order = regiao.order.filter((id) => !saem.includes(id))
    for (const id of saem) delete regiao.sections[id]
    regiao.sections[nosso] = { type: nosso, settings: {} }
    preencher(regiao.sections)
    json(arquivo, regiao)
  }

  const copiar = []
  for (const f of listar(CAMADA)) {
    if (!f.startsWith('templates/')) { copiar.push(f); continue }
    const atual = existsSync(join(tema, f)) ? lerJson(f) : { sections: {}, order: [] }
    if (!refazerPaginas && Object.values(atual.sections).some((s) => s.type.startsWith('nbg-'))) { mantidas.push(f); continue }
    const nova = { ...atual, ...JSON.parse(readFileSync(join(CAMADA, f), 'utf8')) }
    preencher(nova.sections)
    if (f.endsWith('account/register.json')) {
      // O cadastro usa o formulário nativo, que já tem a proteção contra robôs.
      const [id, nativo] = Object.entries(atual.sections).find(([, s]) => s.type === 'main-register') || ['main_register', { type: 'main-register', settings: {} }]
      nova.sections[id] = nativo
      nova.order.push(id)
    }
    json(f, nova)
  }

  const guardar = (f) => {
    const copia = join(tema, '.nbg-original', f)
    if (!existsSync(join(tema, f)) || existsSync(copia)) return
    mkdirSync(dirname(copia), { recursive: true })
    cpSync(join(tema, f), copia)
  }
  for (const f of mudancas.keys()) guardar(f)
  for (const f of copiar) {
    mkdirSync(dirname(join(tema, f)), { recursive: true })
    cpSync(join(CAMADA, f), join(tema, f))
  }
  for (const [f, corpo] of mudancas) {
    mkdirSync(dirname(join(tema, f)), { recursive: true })
    writeFileSync(join(tema, f), corpo)
  }

  // A documentação não diz como o Ipanema lê listas de produtos e páginas; estas linhas mostram.
  const conferir = []
  for (const [f, termo] of [['blocks/products.tpl', 'products_source'], ['sections/main-products-grid.tpl', 'paginate']]) {
    if (!existsSync(join(tema, f))) { conferir.push(`${f}: não existe neste tema`); continue }
    ler(f).split('\n').forEach((linha, n) => { if (linha.includes(termo)) conferir.push(`${f}:${n + 1}: ${linha.trim()}`) })
  }
  return { copiados: copiar.length, alterados: [...mudancas.keys()], mantidas, conferir }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [pasta] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  if (!pasta) { console.error('Uso: node tema/instalar.mjs <pasta do tema baixado> [--refazer-paginas]'); process.exit(1) }
  try {
    const r = instalar(pasta, { refazerPaginas: process.argv.includes('--refazer-paginas') })
    console.log(`${r.copiados} arquivos copiados.\nAlterados (originais em .nbg-original):\n  ${r.alterados.join('\n  ')}`)
    if (r.mantidas.length) console.log(`Páginas mantidas como estão no editor (use --refazer-paginas para voltar ao padrão):\n  ${r.mantidas.join('\n  ')}`)
    console.log(`\nCONFERIR antes de enviar (veja tema/README.md):\n  ${r.conferir.join('\n  ')}`)
  } catch (e) { console.error(`Nada foi alterado. ${e.message}`); process.exit(1) }
}
