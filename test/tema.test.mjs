import { test } from 'node:test'
import assert from 'node:assert'
import vm from 'node:vm'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import Twig from 'twig'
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

test('descontos, frete e parcelas vêm do painel da Nuvemshop', (t) => {
  const antes = { ...dados.regras }
  t.after(() => Object.assign(dados.regras, antes))
  const item = { produto: dados.produtos[0], variante: dados.produtos[0].variants_object[0], quantidade: 1 }
  const todas = () => PAGINAS.map((n) => pagina(n, { itens: [item] }) + pagina(n)).join('')
  const com = (r) => { Object.assign(dados.regras, r); return todas() }

  let html = com({ pix: 7, parcelas: 6, frete: 19900, faixas: [[3, 12]] })
  for (const m of [/7% OFF no Pix/, /6x sem juros/, /acima de <b>R\$ 199<\/b>/, /12% OFF a partir de 3 peças/, /data-combo="3:12"/, /data-parcelas="6"/]) assert.match(html, m)
  assert.doesNotMatch(html, /5% OFF no Pix|10% OFF|R\$ 250|R\$ 350|Sul\/Sudeste|3x sem juros/)

  // Como a loja estava em 22/12/2026: sem desconto no Pix
  html = com({ pix: 0, parcelas: 3, frete: 35000, faixas: [[2, 10], [3, 15], [5, 20]] })
  assert.match(html, /10% a 20% OFF a partir de 2 peças/)
  assert.match(html, /2 peças 10% · 3 a 4 peças 15% · 5\+ peças 20% OFF/)
  assert.match(html, /5\+ peças: 20% OFF, como se 1 peça saísse de graça/)
  assert.doesNotMatch(html, /10% a 15%|Kit Ultimate/)
  assert.doesNotMatch(html, /OFF no Pix|data-pix>/)

  html = com({ faixas: [], leve: [3, 2] })
  assert.match(html, /Leve 3, pague 2/)
  assert.doesNotMatch(html, /data-nbg-combo/)

  // Nada ativo no painel: a loja não promete nada
  html = com({ pix: 0, parcelas: 0, frete: 0, faixas: [], leve: null }).replace(/<div[^>]*data-linha-parcela hidden>.*?<\/div>/g, '')
  assert.doesNotMatch(html, /\d% OFF|OFF no Pix|sem juros|Frete grátis|data-nbg-combo|undefined|NaN|Infinity/)
})

test('combo usa as regras da peça do simulador, não as da primeira do catálogo', (t) => {
  const antes = { ...dados.regras }
  t.after(() => Object.assign(dados.regras, antes))
  const semPromo = dados.criar(['Camiseta Oversized Sem Combo', 'Teste', 'foto-frente', '', ''], 30, { faixas: [], pix: 5 })
  const html = pagina('home', { combo: [semPromo] })
  assert.ok(dados.produtos[0].promotions.getQuantityDiscounts.length > 0)
  const secao = html.split('id="ns-section-combo"')[1].split('</section>')[0]
  assert.doesNotMatch(secao, /data-nbg-combo|% OFF/)
})

test('o painel do combo traz as faixas e o Pix da peça do simulador', (t) => {
  const antes = { ...dados.regras }
  t.after(() => Object.assign(dados.regras, antes))
  const peca = dados.criar(['Camiseta Oversized Combo Próprio', 'Teste', 'foto-frente', '', ''], 31, { faixas: [[2, 10], [4, 25]], pix: 4 })
  const html = pagina('home', { combo: [peca] })
  const painel = html.match(/<div[^>]*data-nbg-combo[^>]*>/)[0]
  assert.match(painel, /data-faixas="2:10,4:25"/)
  assert.match(painel, /data-pix-pct="4"/)
  const secao = html.split('id="ns-section-combo"')[1].split('</section>')[0]
  assert.match(secao, /4\+?<\/b><span>25% OFF/)
  assert.match(secao, /R\$ 120,00/)
})

test('frete por região: cada CEP vê o mínimo da região dele', (t) => {
  const antes = { ...dados.regras }
  t.after(() => Object.assign(dados.regras, antes))
  const item = { produto: dados.produtos[0], variante: dados.produtos[0].variants_object[0], quantidade: 1 }
  const com = (cep, regional = 1) => { Object.assign(dados.regras, { frete: 30000, regional, cep, faixas: [[2, 10], [3, 15]] }); return pagina('cart', { itens: [item] }) }
  let html = com('')
  assert.match(html, /R\$ 250 \(Sul e Sudeste\) ou R\$ 300 \(demais regiões\)/)
  assert.match(html, /data-frete="30000" data-frete-regioes="25000:30000"/)
  assert.match(html, /2 peças 10% · 3\+ peças 15% OFF/)
  assert.doesNotMatch(html, /saísse de graça/)
  assert.match(pagina('home'), /Frete grátis acima de R\$ 250 no Sul e Sudeste/)
  for (const [cep, valor] of [['01310-100', 250], ['26000-000', 250], ['90010-000', 250], ['40010-000', 300], ['70040-010', 300]]) {
    html = com(cep)
    assert.match(html, new RegExp(`data-frete="${valor}00"`), cep)
    assert.doesNotMatch(html, new RegExp(`R\\$ ${550 - valor}`), cep)
  }
  // Sem valor do Sul e Sudeste no tema, só aparece o do painel
  html = com('', 0)
  assert.match(html, /R\$ 300/)
  assert.doesNotMatch(html, /Sudeste|R\$ 250/)
})

test('início, busca e rodapé seguem os produtos e as categorias do painel', () => {
  const html = pagina('home')
  const universos = html.split('id="universos"')[1].split('</section>')[0]
  assert.deepEqual([...universos.matchAll(/<h3[^>]*>(.*?)<\/h3><p>(.*?)<\/p>/g)].map((m) => `${m[1]}: ${m[2]}`), ['Animes Clássicos: Berserk · Yu Yu Hakusho', 'Fighter Series &amp; Games: Mortal Kombat', 'Nova Era: Kimetsu no Yaiba'])
  assert.match(pagina('home', { categorias: [] }).split('id="universos"')[1], /Jogos de luta e games/)
  assert.match(pagina('search'), /n-chip" href="\/nova-era\/kimetsu\/">Kimetsu no Yaiba</)
  assert.deepEqual([...html.split('n-pay"')[1].split('</div>')[0].matchAll(/>([^<]+)<\/span>/g)].map((m) => m[1]), ['Visa', 'Master', 'Elo', 'Boleto', 'Pix'])
  assert.match(html, /do P ao G3\./)
  assert.match(pagina('contact'), /<b>P–G3<\/b>/)
  assert.doesNotMatch(html, /cashback/i)
  assert.match(pagina('home', { settings: { nbg_cashback: '5% de cashback' } }), /5% de cashback/)
})

test('destaques pela categoria: ordem dela, recorte do bloco e foto do produto quando não há recorte', () => {
  const lutadores = [dados.produtos[4], dados.comum, dados.produtos[0]]
  const html = pagina('home', { automatico: true, lutadores, links: [dados.produtos[0].url] })
  const abas = [...html.matchAll(/data-lutador="([^"]*)" data-serie="([^"]*)"[^>]*?data-img="([^"]*)"( data-foto="1")?/g)].map((m) => [m[1], m[2], m[3].split('/').pop(), Boolean(m[4])])
  assert.deepEqual(abas, [['Wolverine', 'X-Men · Oversized', 'recorte-wolverine.webp', true], ['Gambit', 'X-Men', 'foto-frente.webp', true], ['Scorpion', 'Mortal Kombat · Oversized', 'recorte-scorpion.webp', false]])
  assert.match(html, /data-hero-compra data-produto="105"/)
  const lido = (name, categoria) => pagina('home', { automatico: true, links: [], lutadores: [{ ...dados.comum, name, category: { name: categoria, url: '/' } }] }).match(/data-lutador="([^"]*)" data-serie="([^"]*)"/).slice(1).join(' / ')
  assert.equal(lido('Camiseta Oversized - Hiei - Yu Yu Hakusho', 'Camisa Oversized'), 'Hiei / Yu Yu Hakusho · Oversized')
  assert.equal(lido('Camiseta Oversized Batman', 'Camisa Oversized'), 'Batman / Oversized')
  assert.match(html, /n-hero-cutout n-foto/)
})

test('a galeria só abre a coluna de miniaturas com mais de uma foto', () => {
  assert.doesNotMatch(pagina('product'), /n-gal-uma/)
  assert.match(pagina('product', { product: { ...dados.comum, images_count: 1 } }), /class="n-gal n-gal-uma"/)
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

test('título da página inicial vem do painel e não mexe nas outras páginas', () => {
  const tags = '<title>NBG Store</title>\n<meta property="og:title" content="NBG Store" />'
  const titulo = (template, texto, nome = 'NBG Store') => Twig.twig({ ref: 'snippets/nbg/titulo.tpl' }).render({ tags, template, store: { name: nome }, settings: { nbg_titulo_inicio: texto } }).trim()
  const novo = titulo('home', 'Anime & Games | NBG')
  assert.equal(novo, tags.replace('<title>NBG Store<', '<title>Anime &amp; Games | NBG<'))
  for (const igual of [titulo('home', ''), titulo('home', null), titulo('product', 'Novo'), titulo('home', 'Novo', 'Outra')]) assert.equal(igual, tags)
})

test('lutador com endereço parecido não pega a peça errada', () => {
  const [scorpion] = dados.produtos
  const html = pagina('home', { lutadores: [scorpion, dados.semPreco], links: ['/produtos/oversized-scorpion'] })
  assert.match(html, /data-hero-compra data-produto="101"/)
  assert.match(html, /data-lutador="Scorpion"[^>]*data-produto="101"/)
})

test('a tabela de medidas é a da descrição da peça', () => {
  const linhas = (html) => [...html.matchAll(/<tr data-tamanho="(\w+)">.*?<\/tr>/g)].map((m) => [m[1], ...[...m[0].matchAll(/<td>(\d+)/g)].map((c) => c[1])].join(' '))
  const comum = pagina('product', { product: dados.comum })
  assert.deepEqual(linhas(comum), ['P 50 69 20', 'G 56 75 22', 'GG 59 78 23'])
  assert.doesNotMatch(comum, /<p>(&nbsp;|\u00a0)<\/p>|Modelagem Oversized real|Estampa gigante A2 nas costas/)
  assert.equal(comum.split('</p>').length, comum.split(/<p[ >]/).length)
  assert.equal(linhas(pagina('product'))[0], 'P 55 74 24')
  // Sem medida na descrição e sem ser oversized: melhor nenhuma tabela do que a de outra modelagem
  assert.deepEqual(linhas(pagina('product', { product: { ...dados.comum, description: '<p>Caneca</p>' } })), [])
})

test('a página de entrar mostra o formulário de entrar', () => {
  assert.match(pagina('account/login'), /id="login-form"/)
  assert.doesNotMatch(pagina('account/register'), /id="login-form"/)
})

test('opções da janelinha de cupom, atributos do topo e aviso do cadastro', () => {
  const config = Object.fromEntries(PAINEL.settings.map((c) => [c.id, c]))
  assert.equal(config.nbg_janela_cupom.label, 'Mostrar a janelinha de cupom na primeira peça da sacola')
  assert.equal(config.nbg_janela_cupom.setting_type, 'toggle')
  assert.equal(config.nbg_janela_cupom.default, false)
  assert.equal(config.nbg_lembrete_sacola.label, 'Avisar o serviço de WhatsApp sobre a sacola de cliente logado')
  assert.equal(config.nbg_lembrete_sacola.setting_type, 'toggle')
  assert.equal(config.nbg_lembrete_sacola.default, false)
  assert.equal(config.nbg_servico_whatsapp.label, 'Endereço do serviço de WhatsApp')
  assert.equal(config.nbg_servico_whatsapp.default, 'https://nbg-whatsapp.lucaskohler.workers.dev')

  const padrao = pagina('home')
  assert.match(padrao, /data-janela="0"/)
  assert.match(padrao, /data-lembrete="0"/)
  assert.match(padrao, /data-servico="https:\/\/nbg-whatsapp\.lucaskohler\.workers\.dev"/)
  assert.match(padrao, /data-zap="https:\/\/wa\.me\/5511999999999"/)
  assert.doesNotMatch(padrao, /data-cliente-email|data-cliente-telefone/)

  const cliente = { email: 'a"b@example.com', phone: '+55 (11) 99999-9999' }
  const ligado = pagina('home', { settings: { nbg_janela_cupom: true, nbg_lembrete_sacola: true, nbg_servico_whatsapp: 'https://servico.teste' }, customer: cliente })
  assert.match(ligado, /data-janela="1"/)
  assert.match(ligado, /data-lembrete="1"/)
  assert.match(ligado, /data-servico="https:\/\/servico\.teste"/)
  // Página inicial vem de cache público: e-mail e telefone só saem na página da sacola
  assert.doesNotMatch(ligado, /data-cliente-email|data-cliente-telefone/)
  const sacola = pagina('cart', { settings: { nbg_janela_cupom: true, nbg_lembrete_sacola: true }, customer: cliente })
  const email = sacola.match(/data-cliente-email="([^"]*)"/)?.[1]
  assert.ok(email && !email.includes('"') && email.includes('&quot;'), 'e-mail escapado no atributo')
  assert.match(sacola, /data-cliente-telefone="[^"]+"/)
  assert.doesNotMatch(pagina('cart', { settings: { nbg_lembrete_sacola: true }, customer: { email: 'a@b.com' } }), /data-cliente/)
  assert.doesNotMatch(pagina('cart', { settings: {}, customer: cliente }), /data-cliente/)

  const aviso = 'Ao informar seu telefone, você concorda em receber mensagens da NBG Store pelo WhatsApp sobre seu pedido e ofertas.'
  assert.ok(pagina('account/register').includes(aviso))
  assert.ok(!pagina('account/login').includes(aviso))
})

test('a sacola usa LS.cart.items e não LS.data.cart.items', () => {
  const js = ler('tema/camada/static/js/nbg.js')
  assert.doesNotMatch(js, /data\??\.cart\??\.items/)
  assert.match(js, /LS\?\.cart\?\.items/)
  const falsa = ler('tema/previa/loja-falsa.js')
  assert.doesNotMatch(falsa, /data:\s*\{\s*cart:\s*\{[^}]*items/)
  assert.match(falsa, /item_id/)
  const variante = dados.produtos[0].variants_object[0]
  const item = { produto: dados.produtos[0], variante, quantidade: 1, linha: 7 }
  const html = pagina('cart', { itens: [item] })
  assert.match(html, /data-item-id="7"/)
  const previa = JSON.parse(html.match(/window\.__nbgPrevia=(\{[\s\S]*?\})<\/script>/)[1])
  assert.deepEqual(previa.itens, [{ id: variante.id, item_id: 7, name: dados.produtos[0].name, quantity: 1 }])
  assert.equal('items' in previa.cart, false)
})

const ipanema = () => {
  const pasta = mkdtempSync(join(tmpdir(), 'nbg-'))
  const por = (f, v) => { mkdirSync(dirname(join(pasta, f)), { recursive: true }); writeFileSync(join(pasta, f), typeof v === 'string' ? v : JSON.stringify(v)) }
  por('manifest.json', { theme: 'ipanema', theme_version: '1', forked: true })
  por('layouts/layout.tpl', '<html><head>\n{{ component(\'head-tags\') }}\n{% platform_head_content %}\n</head><body>{{ page_template_content }}</body></html>')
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
  assert.equal(ler(pasta, 'layouts/layout.tpl').split('snippets/nbg/titulo.tpl').length, 2)
  assert.ok(!r.conferir.some((c) => c.includes('head-tags')))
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
