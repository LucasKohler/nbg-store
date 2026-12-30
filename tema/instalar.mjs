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
// O título da página inicial sai de um componente da Nuvemshop; o snippet troca só essa parte.
const TAGS = "{{ component('head-tags') }}"
const TAGS_NBG = `{% set nbg_tags %}${TAGS}{% endset %}{% include 'snippets/nbg/titulo.tpl' with { tags: nbg_tags } %}`
export const PAINEL = {
  name: 'NBG',
  settings: [
    { type: 'setting', setting_type: 'text', id: 'nbg_titulo_inicio', label: 'Título da página inicial no Google (vazio usa o nome da loja)', default: 'Camisetas Oversized de Anime, Marvel e Games | NBG Store' },
    { type: 'setting', setting_type: 'text', id: 'nbg_selo_card', label: 'Selo preto dos cards', default: 'Estampa A2' },
    { type: 'setting', setting_type: 'text', id: 'nbg_frete_sul_sudeste', label: 'Frete grátis no Sul e Sudeste, em reais (igual à regra do painel; vazio se não houver)', default: '250' },
    { type: 'setting', setting_type: 'text', id: 'nbg_cashback', label: 'Texto do cashback (vazio não aparece)', default: '' },
    { type: 'setting', setting_type: 'toggle', id: 'nbg_janela_cupom', label: 'Mostrar a janelinha de cupom na primeira peça da sacola', default: false },
    { type: 'setting', setting_type: 'toggle', id: 'nbg_lembrete_sacola', label: 'Avisar o serviço de WhatsApp sobre a sacola de cliente logado', default: false },
    { type: 'setting', setting_type: 'text', id: 'nbg_servico_whatsapp', label: 'Endereço do serviço de WhatsApp', default: 'https://nbg-whatsapp.lucaskohler.workers.dev' }
  ]
}
const REGIOES = [
  { arquivo: 'templates/layout/header.json', nosso: 'nbg-topo', troca: ['header', 'announcement-bar', 'navigation-bar'] },
  { arquivo: 'templates/layout/footer.json', nosso: 'nbg-rodape', troca: ['footer'] }
]
const PRECISA = ['manifest.json', 'sections/main-product.tpl', 'static/js/store.js', 'layouts/layout.tpl', 'config/settings_schema.json', ...REGIOES.map((r) => r.arquivo)]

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
  if (falta.length) throw new Error(`Não parece um tema Ipanema completo. Falta: ${falta.join(', ')}`)
  const ler = (f) => readFileSync(join(tema, f), 'utf8')
  const lerJson = (f) => { try { return JSON.parse(ler(f)) } catch (e) { throw new Error(`${f}: ${e.message}`) } }
  // O pull da CLI grava de qual tema a pasta veio
  const origem = lerJson('manifest.json')
  if ((origem.theme != null && !/ipanema/i.test(JSON.stringify(origem.theme))) || origem.forked !== true) throw new Error('manifest.json não é de um Ipanema com fork. Faça o fork da cópia e baixe com "nuvemshop theme pull"')
  for (const pasta of ['config', 'templates']) for (const f of listar(join(tema, pasta))) if (f.endsWith('.json')) lerJson(`${pasta}/${f}`)
  const mudancas = new Map()
  const sairam = []
  const json = (f, v) => mudancas.set(f, `${JSON.stringify(v, null, 2)}\n`)
  const mantidas = []

  // Tudo é calculado antes; só depois grava. Se algo não encaixa, o tema fica como estava.
  let layout = ler('layouts/layout.tpl')
  layout = layout.replace(/[ \t]*\{# NBG #\}[\s\S]*?nbg\.js[^\n]*\n/, '')
  if (!/<\/head>/i.test(layout)) throw new Error('layouts/layout.tpl não tem </head>')
  const temTags = layout.includes(TAGS)
  layout = layout.replace(TAGS_NBG, TAGS).replace(TAGS, TAGS_NBG)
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
    for (const s of Object.values(atual.sections)) if (!s.type.startsWith('nbg-') && s.type !== 'main-register') sairam.push(`${f}: ${s.type}`)
    if (f.endsWith('account/register.json')) {
      // O cadastro usa o formulário nativo, que já tem a proteção contra robôs.
      const [id, nativo] = Object.entries(atual.sections).find(([, s]) => s.type === 'main-register') || ['main_register', { type: 'main-register', settings: {} }]
      nova.sections[id] = nativo
      nova.order.push(id)
    }
    json(f, nova)
  }

  // Só grava o que muda, e nada que será trocado fica sem cópia.
  const igual = (arquivo, corpo) => existsSync(arquivo) && readFileSync(arquivo).equals(Buffer.from(corpo))
  const gravar = [...copiar.map((f) => [f, readFileSync(join(CAMADA, f))]), ...mudancas].filter(([f, corpo]) => {
    for (const alvo of [f, `.nbg-original/${f}`]) for (let p = dirname(alvo); p !== '.'; p = dirname(p)) {
      if (existsSync(join(tema, p)) && !statSync(join(tema, p)).isDirectory()) throw new Error(`${p} deveria ser uma pasta`)
    }
    if (existsSync(join(tema, f)) && !statSync(join(tema, f)).isFile()) throw new Error(`${f} deveria ser um arquivo`)
    return !igual(join(tema, f), corpo)
  })
  const guardar = (f) => {
    if (!existsSync(join(tema, f))) return
    let copia = join(tema, '.nbg-original', f)
    for (let n = 2; existsSync(copia); n++) {
      if (igual(copia, readFileSync(join(tema, f)))) return
      copia = join(tema, '.nbg-original', `${f}.${n}`)
    }
    mkdirSync(dirname(copia), { recursive: true })
    cpSync(join(tema, f), copia)
  }
  try {
    for (const [f] of gravar) guardar(f)
    for (const [f, corpo] of gravar) {
      mkdirSync(dirname(join(tema, f)), { recursive: true })
      writeFileSync(join(tema, f), corpo)
    }
  } catch (e) {
    throw Object.assign(new Error(`Parou no meio da gravação: ${e.message}\nParte dos arquivos pode ter mudado; os originais estão em .nbg-original. Corrija e rode de novo.`), { noMeio: true })
  }

  // A documentação não diz como o Ipanema lê listas de produtos e páginas; estas linhas mostram.
  const conferir = origem.theme == null ? ['manifest.json: não diz o nome do tema. Confirme que a cópia é do Ipanema'] : []
  if (!temTags) conferir.push('layouts/layout.tpl: sem o componente head-tags; o título da página inicial não mudou')
  for (const [f, termo] of [['blocks/products.tpl', 'products_source'], ['sections/main-products-grid.tpl', 'paginate']]) {
    if (!existsSync(join(tema, f))) { conferir.push(`${f}: não existe neste tema`); continue }
    ler(f).split('\n').forEach((linha, n) => { if (linha.includes(termo)) conferir.push(`${f}:${n + 1}: ${linha.trim()}`) })
  }
  return { gravados: gravar.map(([f]) => f), mantidas, sairam, conferir }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [pasta] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  if (!pasta) { console.error('Uso: node tema/instalar.mjs <pasta do tema baixado> [--refazer-paginas]'); process.exit(1) }
  try {
    const r = instalar(pasta, { refazerPaginas: process.argv.includes('--refazer-paginas') })
    console.log(`${r.gravados.length} arquivos gravados. O que existia antes está em .nbg-original.`)
    if (r.mantidas.length) console.log(`Páginas mantidas como estão no editor (use --refazer-paginas para voltar ao padrão):\n  ${r.mantidas.join('\n  ')}`)
    if (r.sairam.length) console.log(`Seções do tema que saíram destas páginas, trocadas pelo v5. Para manter alguma, adicione de novo no editor:\n  ${r.sairam.join('\n  ')}`)
    console.log(`\nCONFERIR antes de enviar (veja tema/README.md):\n  ${r.conferir.join('\n  ')}`)
  } catch (e) { console.error(e.noMeio ? e.message : `Nada foi alterado. ${e.message}`); process.exit(1) }
}
