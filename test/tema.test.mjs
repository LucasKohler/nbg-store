import { test } from 'node:test'
import assert from 'node:assert'
import vm from 'node:vm'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { instalar, CAMADA, PAINEL } from '../tema/instalar.mjs'
import { pagina, schemas, dados } from '../tema/previa/render.mjs'

const ler = (...p) => readFileSync(join(...p), 'utf8')
const arquivos = readdirSync(CAMADA, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(join(CAMADA, f)).isFile())
const PAGINAS = arquivos.filter((f) => f.startsWith('templates/pages/')).map((f) => f.slice(16, -5))

test('todas as páginas montam sem valor quebrado', () => {
  assert.equal(PAGINAS.length, 10)
  const item = { produto: dados.produtos[0], variante: dados.produtos[0].variants_object[0], quantidade: 2 }
  for (const nome of PAGINAS) for (const op of [{}, { itens: [item] }, { casar: false }]) {
    const html = pagina(nome, op).replace(/<script[\s\S]*?<\/script>/g, '')
    assert.doesNotMatch(html, /undefined|NaN|\[object|\{\{|\{%/, nome)
  }
})

test('página de texto não vira a página de ajuda', () => {
  const html = pagina('page', { page: { name: 'Privacidade', url: '/privacidade/', content: '<p>texto do painel</p>' } })
  assert.match(html, /texto do painel/)
})

test('templates só usam seções, blocos e campos que existem', () => {
  for (const f of arquivos.filter((a) => a.endsWith('.json'))) {
    const t = JSON.parse(ler(CAMADA, f))
    assert.deepEqual([...t.order].sort(), Object.keys(t.sections).sort(), f)
    const confere = (def, pasta) => {
      const s = schemas[`${pasta}/${def.type}.tpl`]
      assert.ok(s, `${f}: ${def.type}`)
      const ids = s.settings.map((c) => c.id)
      for (const id of Object.keys(def.settings)) assert.ok(ids.includes(id), `${f}: ${def.type}.${id}`)
    }
    for (const s of Object.values(t.sections)) {
      confere(s, 'sections')
      assert.deepEqual([...(s.block_order || [])].sort(), Object.keys(s.blocks || {}).sort(), f)
      for (const b of Object.values(s.blocks || {})) confere(b, 'blocks')
    }
  }
})

test('campos usados no Twig existem no painel e nenhum arquivo está vazio', () => {
  const usados = new Set(), painel = PAINEL.settings.map((c) => c.id)
  for (const f of arquivos) {
    assert.ok(statSync(join(CAMADA, f)).size > 0, f)
    if (f.endsWith('.tpl')) for (const [, id] of ler(CAMADA, f).matchAll(/settings\.(nbg_\w+)/g)) usados.add(id)
  }
  assert.deepEqual([...usados].sort(), [...painel].sort())
  new vm.Script(ler(CAMADA, 'static/js/nbg.js'))
})

test('lutador com endereço parecido não pega a peça errada', () => {
  const [scorpion] = dados.produtos
  const html = pagina('home', { lutadores: [scorpion, dados.semPreco], links: ['/produtos/oversized-scorpion'] })
  assert.match(html, /data-hero-compra data-produto="101"/)
  assert.match(html, /data-lutador="Scorpion"[^>]*data-produto="101"/)
})

const ipanema = () => {
  const pasta = mkdtempSync(join(tmpdir(), 'nbg-'))
  const por = (f, v) => { mkdirSync(dirname(join(pasta, f)), { recursive: true }); writeFileSync(join(pasta, f), typeof v === 'string' ? v : JSON.stringify(v)) }
  por('manifest.json', { theme: 'ipanema', theme_version: '1', forked: true })
  por('layouts/layout.tpl', '<html><head>\n{% platform_head_content %}\n</head><body>{{ page_template_content }}</body></html>')
  por('config/settings_schema.json', [{ name: 'Cores', settings: [] }])
  por('templates/layout/header.json', { type: 'header', name: 'Header', sections: { a: { type: 'announcement-bar' }, h: { type: 'header' }, c: { type: 'cart_drawer' } }, order: ['a', 'h', 'c'] })
  por('templates/layout/footer.json', { type: 'footer', name: 'Footer', sections: { f: { type: 'footer' } }, order: ['f'] })
  por('templates/pages/account/register.json', { sections: { form: { type: 'main-register', settings: { x: 1 } } }, order: ['form'] })
  por('templates/pages/blog.json', { sections: {}, order: [] })
  por('sections/main-product.tpl', 'x')
  por('static/js/store.js', 'x')
  por('static/js/nbg.js', 'arquivo de outra pessoa')
  por('templates/pages/home.json', { sections: { n: { type: 'newsletter' } }, order: ['n'] })
  por('blocks/products.tpl', 'a\n{% set p = block.settings.products_source %}')
  return pasta
}
const foto = (pasta) => Object.fromEntries(readdirSync(pasta, { recursive: true }).filter((f) => statSync(join(pasta, f)).isFile()).map((f) => [f, ler(pasta, f)]))

test('instalador monta sobre o tema e pode rodar de novo', (t) => {
  const pasta = ipanema()
  t.after(() => rmSync(pasta, { recursive: true }))
  const antes = foto(pasta)
  const manifesto = ler(pasta, 'manifest.json')
  const r = instalar(pasta)
  const topo = JSON.parse(ler(pasta, 'templates/layout/header.json'))
  assert.deepEqual(topo.order, ['nbg-topo', 'c'])
  assert.equal(topo.type, 'header')
  assert.equal(topo.sections['nbg-topo'].settings.menu, 'navigation')
  assert.deepEqual(JSON.parse(ler(pasta, 'templates/layout/footer.json')).order, ['nbg-rodape'])
  assert.deepEqual(JSON.parse(ler(pasta, 'config/settings_schema.json')).map((p) => p.name), ['Cores', 'NBG'])
  const cadastro = JSON.parse(ler(pasta, 'templates/pages/account/register.json'))
  assert.deepEqual(cadastro.order, ['conta', 'form'])
  assert.deepEqual(cadastro.sections.form.settings, { x: 1 })
  assert.equal(ler(pasta, 'layouts/layout.tpl').split('nbg.css').length, 2)
  assert.equal(ler(pasta, 'templates/pages/blog.json'), antes[join('templates', 'pages', 'blog.json')])
  assert.equal(ler(pasta, '.nbg-original/layouts/layout.tpl'), antes[join('layouts', 'layout.tpl')])
  assert.ok(!r.conferir.some((c) => c.startsWith('manifest.json')))
  assert.equal(ler(pasta, 'manifest.json'), manifesto)
  assert.ok(r.conferir.includes('blocks/products.tpl:2: {% set p = block.settings.products_source %}'))

  assert.equal(ler(pasta, '.nbg-original/static/js/nbg.js'), 'arquivo de outra pessoa')
  assert.ok(r.sairam.includes('templates/pages/home.json: newsletter'))

  const home = join(pasta, 'templates/pages/home.json')
  const editada = JSON.parse(readFileSync(home, 'utf8'))
  editada.sections.lutadores.settings.editado = 'no painel'
  writeFileSync(home, `${JSON.stringify(editada, null, 2)}\n`)
  const primeira = foto(pasta)
  instalar(pasta)
  assert.deepEqual(foto(pasta), primeira, 'a segunda vez não muda nada')
  writeFileSync(join(pasta, 'static/js/nbg.js'), 'minha edição')
  writeFileSync(join(pasta, 'manifest.json'), '{"theme":null,"forked":true}')
  assert.ok(instalar(pasta, { refazerPaginas: true }).conferir.some((c) => c.startsWith('manifest.json')))
  assert.equal(ler(pasta, '.nbg-original/static/js/nbg.js.2'), 'minha edição')
  assert.match(ler(pasta, '.nbg-original/templates/pages/home.json.2'), /no painel/)
  assert.doesNotMatch(readFileSync(home, 'utf8'), /no painel/)
  assert.deepEqual(JSON.parse(ler(pasta, 'templates/pages/account/register.json')).order, ['conta', 'form'])
})

test('instalador recusa pasta errada sem gravar nada', (t) => {
  const pasta = ipanema()
  t.after(() => rmSync(pasta, { recursive: true }))
  writeFileSync(join(pasta, 'templates/layout/footer.json'), '{ quebrado')
  const recusa = (motivo) => { const antes = foto(pasta); assert.throws(() => instalar(pasta), motivo); assert.deepEqual(foto(pasta), antes) }
  recusa(/footer\.json/)
  writeFileSync(join(pasta, 'templates/layout/footer.json'), '{"sections":{},"order":[]}')
  writeFileSync(join(pasta, 'templates/pages/blog.json'), '{ quebrado')
  recusa(/blog\.json/)
  writeFileSync(join(pasta, 'templates/pages/blog.json'), '{"sections":{},"order":[]}')
  mkdirSync(join(pasta, 'static/css/nbg.css'), { recursive: true })
  recusa(/nbg\.css deveria ser um arquivo/)
  rmSync(join(pasta, 'static/css/nbg.css'), { recursive: true })
  rmSync(join(pasta, 'templates/pages/account'), { recursive: true, force: true })
  writeFileSync(join(pasta, 'templates/pages/account'), 'x')
  recusa(/account deveria ser uma pasta/)
  rmSync(join(pasta, 'templates/pages/account'))
  for (const outro of [{ theme: 'outro', forked: true }, { theme: 'ipanema', forked: false }]) {
    writeFileSync(join(pasta, 'manifest.json'), JSON.stringify(outro))
    recusa(/manifest\.json/)
  }
  rmSync(join(pasta, 'static/js/store.js'))
  recusa(/store\.js/)
  rmSync(join(pasta, 'layouts'), { recursive: true })
  assert.throws(() => instalar(pasta), /layouts\/layout\.tpl/)
})
