// Os cenários do proposal que só existem no navegador, contra a prévia. Usa o Chrome instalado.
import { test, before, after } from 'node:test'
import assert from 'node:assert'
import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { chromium } from 'playwright-core'
import { pagina, dados } from '../tema/previa/render.mjs'

let servidor, chrome, B
before(async () => {
  servidor = spawn(process.execPath, ['tema/previa/servidor.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: '0' } })
  B = await new Promise((ok, erro) => {
    servidor.stdout.on('data', (d) => { const m = String(d).match(/http:\S+/); if (m) ok(m[0]) })
    servidor.on('exit', () => erro(new Error('a prévia não abriu')))
  })
  chrome = await chromium.launch({ channel: 'chrome' })
})
after(async () => { await chrome?.close(); servidor?.kill() })

const abrir = async (t, caminho, op = {}) => {
  const { init, ...opcoes } = op
  const contexto = await chrome.newContext({ viewport: { width: 1440, height: 900 }, ...opcoes })
  if (init) await contexto.addInitScript(init)
  // As fontes não importam aqui, e o teste não depende da internet
  await contexto.route((u) => u.hostname !== 'localhost', (r) => r.abort())
  const p = await contexto.newPage()
  const erros = []
  p.on('pageerror', (e) => erros.push(String(e)))
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []) })
  await p.goto(B + caminho)
  return p
}
const espera = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 5000 })
const contador = (p) => p.locator('[data-nbg-contador]').textContent()

test('as 10 páginas abrem pelas rotas, e só elas', async () => {
  const codigo = async (c) => (await fetch(B + c)).status
  for (const c of ['/', '/camisetas/', '/busca/?q=a', '/produtos/oversized-scorpion/', '/comprar/', '/contato/', '/privacidade/', '/account/login/', '/account/register/']) assert.equal(await codigo(c), 200, c)
  assert.equal(await codigo('/nada'), 404)
  assert.equal(await codigo('/static/templates/pages/home.json'), 404)
  assert.notEqual(await codigo('/static/..%2ftemplates/pages/home.json'), 200)
  assert.notEqual(await codigo('/%E0%A4%A'), 200)
  // Alvo que nem é um endereço: a prévia responde e continua de pé
  await new Promise((ok, erro) => { const c = connect(new URL(B).port, 'localhost', () => c.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); c.on('data', () => {}); c.on('close', ok); c.on('error', erro) })
  assert.equal(await codigo('/'), 200)
})

for (const [nome, tela] of [['desktop', { width: 1440, height: 900 }], ['celular', { width: 360, height: 740 }]]) {
  test(`as 10 páginas funcionam no ${nome}`, async (t) => {
    const p = await abrir(t, '/', { viewport: tela })
    for (const c of ['/', '/camisetas/', '/busca/?q=a', '/produtos/oversized-scorpion/', '/comprar/', '/contato/', '/privacidade/', '/account/login/', '/account/register/', '/nada']) {
      await p.goto(B + c)
      assert.ok(await p.locator('h1').first().isVisible(), `${c} sem título`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${c} rola de lado`)
      assert.deepEqual(await p.evaluate(async () => {
        const esticadas = []
        for (const i of document.images) {
          i.loading = 'eager'
          await i.decode().catch(() => {})
          if (!i.offsetHeight || !i.naturalWidth || getComputedStyle(i).objectFit !== 'fill') continue
          if (Math.abs(i.offsetWidth / i.offsetHeight / (i.naturalWidth / i.naturalHeight) - 1) > 0.02) esticadas.push(`${i.src} ${i.offsetWidth}x${i.offsetHeight}`)
        }
        return esticadas
      }), [], `${c} com foto esticada`)
    }
  })
}

// O overflow do body esconde a sobra do scrollWidth no computador; no celular ela alarga a tela e a página desliza com o dedo
test('no celular a página não desliza de lado', async (t) => {
  for (const width of [360, 412]) {
    const p = await abrir(t, '/', { viewport: { width, height: 780 }, isMobile: true, hasTouch: true })
    for (const c of ['/', '/camisetas/', '/busca/?q=a', '/produtos/oversized-scorpion/', '/comprar/', '/contato/', '/privacidade/', '/account/login/', '/account/register/', '/nada']) {
      await p.goto(B + c)
      // A foto da moldura cresce aos poucos até o tamanho de espera: mede com as animações no fim
      const largura = await p.evaluate(async () => {
        const quadro = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        await quadro()
        for (const a of document.getAnimations()) if (Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish()
        await quadro()
        return Math.max(innerWidth, document.documentElement.scrollWidth)
      })
      assert.equal(largura, width, `${c} em ${width}`)
    }
  }
})

test('escolher um lutador troca nome, foto, cor, preço e tamanhos', async (t) => {
  const p = await abrir(t, '/')
  await p.evaluate(() => { const a = document.querySelector('.n-fighter[data-lutador=Akaza]'); a.dataset.centavos = 20000 })
  await p.locator('.n-fighter[data-lutador=Akaza]').click()
  await espera(p, () => document.querySelector('[data-hero=gigante]').textContent === 'Akaza')
  await espera(p, () => document.querySelector('.n-hero [data-preco]').textContent === 'R$ 200,00')
  assert.match(await p.locator('[data-hero=img]').getAttribute('src'), /akaza/)
  assert.equal(await p.locator('[data-hero=visual]').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(240, 82, 143)')
  assert.equal(await p.locator('.n-hero-copy').getAttribute('data-produto'), '104')
  assert.equal(await p.locator('.n-hero [data-opcao]').count(), 7)
})

test('botões e preços dos cards ficam alinhados na fileira, com nomes de qualquer tamanho', async (t) => {
  for (const [caminho, card] of [['/', '.n-card'], ['/camisetas/', '.n-pcard']]) {
    for (const width of [1440, 390]) {
      const p = await abrir(t, caminho, { viewport: { width, height: 900 }, reducedMotion: 'reduce' })
      const tortos = await p.evaluate((card) => {
        const cards = [...document.querySelectorAll(card)].filter((c) => c.offsetParent)
        cards.forEach((c, i) => { if (i % 2) c.querySelector('h3 a').textContent = 'Camiseta Oversized - Wolverine X Homem Aranha - Coleção Avengers' })
        const fileiras = Map.groupBy(cards, (c) => Math.round(c.getBoundingClientRect().top))
        return [...fileiras.values()].flatMap((f) => ['.n-btn', '[data-preco]'].filter((s) => new Set(f.map((c) => Math.round(c.querySelector(s).getBoundingClientRect().top))).size > 1))
      }, card)
      assert.deepEqual(tortos, [], `${caminho} em ${width}`)
    }
  }
})

test('lutador fora da lista da seção busca preço e tamanhos na página da peça', async (t) => {
  const p = await abrir(t, '/?sem-produtos')
  assert.ok(await p.locator('[data-hero=precos]').isHidden())
  await p.evaluate(() => { document.querySelector('.n-fighter[data-lutador=Akaza]').dataset.link = '/produtos/oversized-scorpion/' })
  // A primeira resposta falha, como numa loja ocupada
  let pedidos = 0
  await p.route('**/produtos/oversized-scorpion/', (r) => (pedidos++ ? r.continue() : r.fulfill({ status: 503, body: '' })))
  await p.locator('.n-fighter[data-lutador=Akaza]').click()
  await espera(p, () => document.querySelectorAll('.n-hero [data-opcao]').length === 7)
  assert.ok(await p.locator('[data-hero=precos]').isVisible())
  assert.match(await p.locator('.n-hero [data-preco]').textContent(), /^R\$ [1-9]/)
  assert.equal(await p.locator('.n-hero-copy').getAttribute('data-produto'), '101')
})

test('lutador: depois de duas respostas 503, escolher outra aba e voltar refaz a busca', async (t) => {
  const p = await abrir(t, '/?sem-produtos')
  await p.evaluate(() => { document.querySelector('.n-fighter[data-lutador=Akaza]').dataset.link = '/produtos/oversized-scorpion/' })
  let pedidos = 0
  await p.route('**/produtos/oversized-scorpion/', (r) => (pedidos++ < 2 ? r.fulfill({ status: 503, body: '' }) : r.continue()))
  const primeira = p.waitForResponse((r) => r.url().includes('/produtos/oversized-scorpion/'))
  await p.locator('.n-fighter[data-lutador=Akaza]').click()
  await primeira
  await p.waitForResponse((r) => r.url().includes('/produtos/oversized-scorpion/'))
  await p.waitForTimeout(100)
  await p.locator('.n-fighter[data-lutador=Scorpion]').click()
  await espera(p, () => document.querySelector('[data-hero=gigante]').textContent === 'Scorpion')
  await p.locator('.n-fighter[data-lutador=Akaza]').click()
  await espera(p, () => document.querySelectorAll('.n-hero [data-opcao]').length === 7)
  assert.ok(await p.locator('[data-hero=precos]').isVisible())
  assert.match(await p.locator('.n-hero [data-preco]').textContent(), /^R\$ [1-9]/)
  assert.equal(await p.locator('.n-hero-copy').getAttribute('data-produto'), '101')
})

test('lutador: depois de duas respostas 503, tocar de novo na mesma aba refaz a busca', async (t) => {
  const p = await abrir(t, '/?sem-produtos')
  await p.evaluate(() => { document.querySelector('.n-fighter[data-lutador=Akaza]').dataset.link = '/produtos/oversized-scorpion/' })
  let pedidos = 0
  await p.route('**/produtos/oversized-scorpion/', (r) => (pedidos++ < 2 ? r.fulfill({ status: 503, body: '' }) : r.continue()))
  const aba = p.locator('.n-fighter[data-lutador=Akaza]')
  const segunda = p.waitForResponse(() => pedidos === 2)
  await aba.click()
  await segunda
  await p.waitForTimeout(100)
  await aba.click()
  await espera(p, () => document.querySelectorAll('.n-hero [data-opcao]').length === 7)
  assert.ok(await p.locator('[data-hero=precos]').isVisible())
})

test('lutador: a linha do Pix aparece só na peça que tem desconto', async (t) => {
  const lutadores = dados.destaques.map((_, i) => dados.criar([`Oversized Teste ${i}`, 'Teste', 'foto-frente', '', ''], 40 + i, { pix: i === 1 ? 5 : 0 }))
  const html = pagina('home', { lutadores })
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  await p.route(B + '/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
  await p.goto(B + '/')
  const linha = p.locator('.n-hero .n-price-pix')
  assert.equal(await linha.isVisible(), false)
  await p.locator('.n-fighter').nth(1).click()
  await espera(p, () => document.querySelector('.n-hero [data-pix]').textContent === 'R$ 118,75')
  assert.match(await linha.textContent(), /5% OFF no Pix/)
  assert.equal(await linha.isVisible(), true)
  await p.locator('.n-fighter').nth(2).click()
  await espera(p, () => document.querySelector('.n-hero .n-price-pix').hidden)
})

test('sem tamanho nada entra na sacola; com tamanho entra a peça escolhida', async (t) => {
  const p = await abrir(t, '/')
  const pedidos = []
  p.on('request', (r) => { if (r.method() === 'POST') pedidos.push(r.postData()) })
  await p.locator('.n-hero [data-nbg-add]').click()
  assert.ok(await p.locator('dialog.n-folha').evaluate((d) => d.open))
  await p.locator('.n-folha .n-btn-buy').click()
  assert.deepEqual(pedidos, [])
  assert.equal(await contador(p), '0')
  await p.locator('.n-folha [data-opcao=G]').click()
  await p.locator('.n-folha .n-btn-buy').click()
  await espera(p, () => document.querySelector('[data-nbg-contador]').textContent === '1')
  assert.equal(pedidos.length, 1)
  assert.match(decodeURIComponent(pedidos[0]), /124[\s\S]*G/)
})

test('com menos movimento o conteúdo aparece e nada anima', async (t) => {
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  assert.equal(await p.locator('.n-espera').count(), 0)
  await p.locator('.n-fighter[data-lutador=Gojo]').click()
  assert.equal(await p.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).length), 0)
  await espera(p, () => document.querySelector('[data-hero=gigante]').textContent === 'Gojo')
})

test('dois pedidos juntos: o que falha não é dado como adicionado', async (t) => {
  const p = await abrir(t, '/camisetas/', { reducedMotion: 'reduce' })
  await p.evaluate(() => {
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo, erro) => {
      const primeiro = form.querySelector('[name=add_to_cart]').value === '101'
      setTimeout(() => { if (primeiro) { document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} })); certo() } else erro() }, primeiro ? 150 : 400)
    }
    const [a, b] = document.querySelectorAll('.n-pcard')
    for (const card of [a, b]) { card.querySelector('[data-opcao=G]').click(); card.querySelector('[data-nbg-add]').click() }
  })
  const botao = (n) => p.locator('.n-pcard').nth(n).locator('[data-nbg-add]')
  await espera(p, () => document.querySelector('.n-pcard [data-nbg-add]').textContent === 'Adicionado ✓')
  assert.equal(await botao(1).textContent(), 'Adicionando…')
  await espera(p, () => document.querySelector('.n-toast').textContent.includes('Não deu para adicionar'))
  assert.match(await botao(1).textContent(), /^Adicionar/)
})

test('o preço acompanha a variação na compra rápida', async (t) => {
  const p = await abrir(t, '/busca/?q=ciclope preta', { reducedMotion: 'reduce' })
  assert.equal(await p.locator('.n-pcard-price s').textContent(), 'R$ 149,00')
  await p.locator('.n-pcard [data-nbg-add]').click()
  for (const o of ['G', 'Preto', 'Costas']) await p.locator(`.n-folha [data-opcao="${o}"]`).click()
  assert.equal(await p.locator('.n-folha-preco').textContent(), 'R$ 125,00')
  await p.locator('.n-folha [data-opcao="Frente e costas"]').click()
  assert.equal(await p.locator('.n-folha-preco').textContent(), 'R$ 145,00')
  await p.locator('.n-folha .n-btn-buy').click()
  assert.equal(await p.locator('.n-pcard [data-preco]').textContent(), 'R$ 145,00')
  // Esta variação não tem desconto: o "de R$ 149,00" sai do card
  assert.equal(await p.locator('.n-pcard-price s').isVisible(), false)
})

test('Pix por peça: peça com 5% mantém o desconto ao trocar a variante com a loja em 7%', async (t) => {
  const antes = dados.regras.pix
  t.after(() => { dados.regras.pix = antes })
  dados.regras.pix = 7
  const peca = dados.criar(['Camiseta Oversized Ciclope Preta', 'X-Men', 'foto-ciclope', '', ''], 13, {
    pix: 5,
    mais: (c) => (c[2] === 'Frente e costas' ? 2000 : 0),
    variations: [
      { id: 1, name: 'Tamanho', options: ['P', 'M', 'G', 'GG'].map((t) => ({ id: t, name: t })) },
      { id: 2, name: 'Cor', options: ['Preto', 'Off-white'].map((t) => ({ id: t, name: t })) },
      { id: 3, name: 'Local da estampa', options: ['Costas', 'Frente e costas'].map((t) => ({ id: t, name: t })) }
    ]
  })
  const html = pagina('product', { product: peca })
  const p = await abrir(t, '/produtos/camiseta-oversized-ciclope-preta/', { reducedMotion: 'reduce' })
  await p.route('**/produtos/camiseta-oversized-ciclope-preta/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
  await p.goto(`${B}/produtos/camiseta-oversized-ciclope-preta/`)
  assert.match(await p.locator('.n-topbar').textContent(), /7% OFF no Pix/)
  assert.match(await p.locator('.n-pdp-pix-l').textContent(), /R\$ 118,75/)
  assert.match(await p.locator('.n-pdp-pix-l').textContent(), /5% OFF no Pix/)
  for (const o of ['G', 'Preto', 'Frente e costas']) await p.locator(`.n-buybox [data-opcao="${o}"]`).click()
  await p.waitForTimeout(50)
  assert.equal(await p.locator('.n-pdp-pix').textContent(), 'R$ 137,75')
  assert.match(await p.locator('.n-pdp-pix-l').textContent(), /5% OFF no Pix/)
})

test('peça sem preço público não mostra valor em lugar nenhum', async (t) => {
  const p = await abrir(t, '/produtos/oversized-scorpion-premium/', { reducedMotion: 'reduce' })
  await p.locator('.n-buybox [data-opcao=G]').click()
  assert.equal(await p.locator('[data-preco-fixo]').textContent(), '')
  await p.goto(`${B}/busca/?q=premium`)
  await p.locator('.n-pcard [data-nbg-add]').click()
  assert.doesNotMatch(await p.locator('.n-folha').textContent(), /R\$/)
})

test('trocar a variação calcula o frete de novo', async (t) => {
  const p = await abrir(t, '/produtos/oversized-scorpion/', { reducedMotion: 'reduce' })
  await p.locator('.n-buybox [data-opcao=M]').click()
  await p.fill('.js-shipping-input', '26210000')
  await p.locator('.js-calculate-shipping').click()
  const resposta = p.locator('.js-shipping-calculator-response')
  await resposta.waitFor({ state: 'visible' })
  const antes = await p.locator('#shipping-variant-id').inputValue()
  await p.locator('.n-buybox [data-opcao=M]').click()
  await p.locator('.n-buybox [data-opcao=G]').click()
  assert.equal(await resposta.isVisible(), false)
  assert.notEqual(await p.locator('#shipping-variant-id').inputValue(), antes)
  await resposta.waitFor({ state: 'visible' })
})

test('frete: vale a última variação, mesmo com respostas fora de ordem', async (t) => {
  const p = await abrir(t, '/produtos/oversized-scorpion/', { reducedMotion: 'reduce' })
  const pedidos = []
  await p.route('**/frete/', (r) => pedidos.push({ id: new URLSearchParams(r.request().postData()).get('variant_id'), r }))
  const responder = ({ id, r }) => r.fulfill({ json: { success: true, html: `frete ${id}` } })
  const chegar = async (n) => { for (let i = 0; pedidos.length < n && i < 100; i++) await p.waitForTimeout(20); assert.equal(pedidos.length, n) }
  const resposta = p.locator('.js-shipping-calculator-response')
  await p.locator('.n-buybox [data-opcao=M]').click()
  await p.fill('.js-shipping-input', '26210000')
  await p.locator('.js-calculate-shipping').click()
  await chegar(1)
  for (const [n, o] of [[2, 'G'], [3, 'GG']]) { await p.locator(`.n-buybox [data-opcao="${o}"]`).click(); await chegar(n) }
  const atual = await p.locator('#shipping-variant-id').inputValue()
  assert.equal(pedidos[2].id, atual)
  await responder(pedidos[1])
  await p.waitForTimeout(150)
  assert.equal(await resposta.isVisible(), false)
  await responder(pedidos[2])
  await resposta.waitFor({ state: 'visible' })
  await responder(pedidos[0])
  await p.waitForTimeout(150)
  assert.equal(await resposta.textContent(), `frete ${atual}`)
})

test('frete: voltar ao mesmo tamanho com outro CEP não traz a resposta do CEP antigo', async (t) => {
  const p = await abrir(t, '/produtos/oversized-scorpion/', { reducedMotion: 'reduce' })
  const pedidos = []
  await p.route('**/frete/', (r) => pedidos.push({ corpo: new URLSearchParams(r.request().postData()), r }))
  const responder = ({ corpo, r }) => r.fulfill({ json: { success: true, html: `CEP ${corpo.get('cep')}` } })
  const chegar = async (n) => { for (let i = 0; pedidos.length < n && i < 100; i++) await p.waitForTimeout(20); assert.equal(pedidos.length, n) }
  const resposta = p.locator('.js-shipping-calculator-response')
  await p.locator('.n-buybox [data-opcao=M]').click()
  await p.fill('.js-shipping-input', '11111111')
  await p.locator('.js-calculate-shipping').click()
  await chegar(1)
  await p.locator('.n-buybox [data-opcao=G]').click()
  await chegar(2)
  await p.fill('.js-shipping-input', '22222222')
  await p.locator('.n-buybox [data-opcao=M]').click()
  await chegar(3)
  assert.equal(pedidos[0].corpo.get('variant_id'), pedidos[2].corpo.get('variant_id'))
  await responder(pedidos[2])
  await resposta.waitFor({ state: 'visible' })
  await responder(pedidos[0])
  await p.waitForTimeout(150)
  assert.equal(await resposta.textContent(), 'CEP 22222222')
})

test('o selo de desconto da sacola acompanha a quantidade', async (t) => {
  await fetch(`${B}/comprar/`, { method: 'POST', headers: { 'x-ajax': '1' }, body: new URLSearchParams({ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }) })
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  const selo = p.locator('.n-selo-combo')
  assert.match(await selo.textContent(), /Desconto ativo/)
  for (let i = 0; i < 9 && /ativo/.test(await selo.textContent()); i++) {
    await p.locator('.js-cart-quantity-minus').first().click()
    await p.waitForTimeout(150)
  }
  assert.match(await selo.textContent(), /10% a 20% OFF a partir de 2 peças/)
})

for (const [nome, viewport, foto] of [['desktop', { width: 1440, height: 900 }, 100], ['celular', { width: 390, height: 844 }, 76]]) {
  test(`sacola no ${nome}: item alinhado e resumo em uma linha por valor`, async (t) => {
    const p = await abrir(t, '/', { viewport })
    await p.locator('.n-hero [data-opcao=G]').click()
    // A sacola da prévia é uma só para todos os testes: vale a resposta deste pedido, não o contador
    const posta = p.waitForResponse((r) => r.request().method() === 'POST')
    await p.locator('.n-hero [data-nbg-add]').click()
    await posta
    await p.goto(B + '/comprar/')
    const m = await p.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect()
      const [img, nome, preco, sub, total, caixa] = ['.n-citem-img', '.n-citem-nome', '.n-citem-preco', '.cart-subtotal', '.cart-total', '.n-totais'].map(r)
      return { foto: img.width, aoLado: nome.left > img.right && preco.top < img.bottom, sub: sub.width / caixa.width, total: total.width / caixa.width, abaixo: total.top >= sub.bottom }
    })
    assert.deepEqual({ ...m, foto: Math.round(m.foto) }, { foto, aoLado: true, sub: 1, total: 1, abaixo: true })
    const aviso = p.locator('.n-aviso-zap')
    assert.equal(await aviso.textContent(), 'Ao informar seu telefone, você concorda em receber mensagens da NBG Store pelo WhatsApp sobre seu pedido e ofertas.')
    assert.ok((await aviso.boundingBox()).y > (await p.locator('.n-finalizar').boundingBox()).y)
    // Ao mudar a quantidade, a loja troca a linha do desconto por este HTML, sem as nossas classes
    const refeita = await p.evaluate(() => {
      const caixa = document.querySelector('.js-total-promotions')
      caixa.style.display = ''
      caixa.innerHTML = '<div class="promotions-wrapper"><span class="js-total-promotions-detail-row total-promotions-row"><span class="cart-promotion-detail">15% OFF em todos os produtos comprando 3 ou mais:</span><span class="cart-promotion-number">-R$44,96</span></span></div>'
      const [linha, valor, geral] = ['.total-promotions-row', '.cart-promotion-number', '.n-totais'].map((s) => document.querySelector(s))
      return [Math.round(geral.getBoundingClientRect().right - valor.getBoundingClientRect().right), linha.offsetWidth === geral.clientWidth, getComputedStyle(valor).color]
    })
    assert.deepEqual(refeita, [0, true, 'rgb(14, 122, 79)'])
  })
}

test('o simulador do combo segue as faixas do painel', async (t) => {
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  const c = (nome) => p.locator(`[data-combo="${nome}"]`).textContent()
  assert.deepEqual(await p.locator('[data-pecas]').allTextContents(), ['1peça', '210% OFF', '315% OFF', '5+20% OFF'])
  assert.equal(await c('falta'), 'Falta 1 para 10% OFF')
  const umaPeca = async () => {
    assert.equal(await c('frase'), '1 oversized:')
    assert.equal(await c('total'), 'R$ 125,00')
    assert.equal(await p.locator('[data-combo=cheio]').isVisible(), false)
  }
  await umaPeca()
  await p.locator('[data-pecas="2"]').click()
  assert.equal(await c('falta'), '10% ativo · Falta 1 para 15% OFF')
  assert.equal(await c('total'), 'R$ 225,00')
  assert.equal(await c('frase'), '2 oversized com 10% OFF:')
  assert.equal(await p.locator('[data-combo=cheio]').isVisible(), true)
  await p.locator('[data-pecas="1"]').click()
  await umaPeca()
  await p.locator('[data-pecas="5"]').click()
  assert.equal(await c('falta'), '20% OFF ativado!')
  assert.equal(await c('total'), 'R$ 500,00')
  assert.equal(await p.locator('[data-combo=frete]').evaluate((e) => e.style.width), '100%')
})

test('o simulador do combo usa as faixas e o Pix do painel da peça', async (t) => {
  const peca = dados.criar(['Camiseta Oversized Combo Próprio', 'Teste', 'foto-frente', '', ''], 31, { faixas: [[2, 10], [4, 25]], pix: 9 })
  const html = pagina('home', { combo: [peca] })
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  await p.route(B + '/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
  await p.goto(B + '/')
  const c = (nome) => p.locator(`[data-combo="${nome}"]`).textContent()
  await p.locator('[data-pecas="4"]').click()
  assert.equal(await c('frase'), '4 oversized com 25% OFF:')
  assert.equal(await c('total'), 'R$ 375,00')
  assert.equal(await c('pix'), 'R$ 341,25')
})

test('a barra de frete da sacola usa o mínimo do painel', async (t) => {
  const r = await (await fetch(`${B}/comprar/`, { method: 'POST', headers: { 'x-ajax': '1' }, body: new URLSearchParams({ add_to_cart: 101, 'variation[0]': 'M', quantity: 1 }) })).json()
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  const esperado = r.total >= 35000 ? 'Liberado!' : `Faltam R$ ${((35000 - r.total) / 100).toFixed(2).replace('.', ',')}`
  await espera(p, (e) => document.querySelector('[data-falta]').textContent === e, esperado)
})

test('com frete por região, o CEP digitado muda o que falta', async (t) => {
  await fetch(`${B}/comprar/`, { method: 'POST', headers: { 'x-ajax': '1' }, body: new URLSearchParams({ add_to_cart: 101, 'variation[0]': 'M', quantity: 1 }) })
  const p = await abrir(t, '/')
  await p.route('**/comprar/', async (r) => {
    const resposta = await r.fetch()
    await r.fulfill({ response: resposta, body: (await resposta.text()).replace('data-frete-regioes=""', 'data-frete-regioes="25000:30000"').replace(/data-centavos="\d+"/, 'data-centavos="20000"') })
  })
  await p.goto(`${B}/comprar/`)
  await espera(p, () => document.querySelector('[data-falta]').textContent)
  for (const [cep, falta] of [['70040-010', 'Faltam R$ 100,00'], ['01310-100', 'Faltam R$ 50,00'], ['40010-000', 'Faltam R$ 100,00'], ['90010-000', 'Faltam R$ 50,00']]) {
    await p.evaluate((c) => { document.querySelector('[data-nbg-carrinho] .js-shipping-calculator-current-zip').textContent = c }, cep)
    await espera(p, (f) => document.querySelector('[data-falta]').textContent === f, falta)
  }
})

test('peça com uma foto só mostra a foto grande', async (t) => {
  const p = await abrir(t, '/')
  await p.route('**/produtos/oversized-scorpion/', async (r) => {
    const resposta = await r.fetch()
    await r.fulfill({ response: resposta, body: (await resposta.text()).replace('class="n-gal"', 'class="n-gal n-gal-uma"').replace(/<div class="n-thumbs">[\s\S]*?<\/div>/, '') })
  })
  await p.goto(`${B}/produtos/oversized-scorpion/`)
  assert.ok(await p.evaluate(() => !document.querySelector('.n-thumbs') && document.querySelector('.n-stage').offsetWidth / document.querySelector('.n-gal').offsetWidth > 0.98))
})

const AVISO_CUPOM = 'O cupom VOLTA5 vale para 1 peça. Com 2 ou mais, vale o desconto progressivo.'
const postaSacola = (corpo) => fetch(`${B}/comprar/`, { method: 'POST', headers: { 'x-ajax': '1' }, body: new URLSearchParams(corpo) }).then((r) => r.json())
const esvaziarSacola = async () => {
  const html = await (await fetch(`${B}/comprar/`)).text()
  for (const [, id] of html.matchAll(/<div class="n-citem[^>]*data-item-id="(\d+)"/g)) await postaSacola({ mudar: id, quantidade: 0 })
}
const sacolaCom = async (t, itens) => {
  await esvaziarSacola()
  t.after(esvaziarSacola)
  for (const item of itens) await postaSacola(item)
}
const cupomFalso = (p, falhar = false) => p.evaluate((falhar) => {
  window.__remocoes = 0
  document.addEventListener('click', (e) => {
    const botao = e.target.closest('.js-remove-coupon')
    if (!botao) return
    window.__remocoes++
    if (falhar) return
    // Como na Nuvemshop: esconde a linha e deixa o código no texto
    botao.closest('.js-coupon-applied').style.display = 'none'
  })
}, falhar)
const aplicarCupom = (p, codigo, atraso = 0) => p.evaluate(({ codigo, atraso }) => {
  const poe = () => {
    const caixa = document.querySelector('[data-nbg-carrinho] [data-store="coupon-input"]')
    caixa.querySelector('.js-coupon-applied').style.display = ''
    caixa.querySelector('.js-coupon-applied-code-text').textContent = codigo
  }
  if (atraso) setTimeout(poe, atraso)
  else poe()
}, { codigo, atraso })

test('cupom VOLTA5: com 1 peça aplicado, não remove', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p)
  await aplicarCupom(p, 'VOLTA5')
  await p.waitForTimeout(150)
  assert.equal(await p.evaluate(() => window.__remocoes), 0)
  assert.equal(await p.locator('.n-toast').count(), 0)
  assert.equal(await p.locator('.js-coupon-applied-code-text').textContent(), 'VOLTA5')
})

test('cupom VOLTA5: ao ir de 1 para 2 peças, remove uma vez e avisa', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p)
  await aplicarCupom(p, 'VOLTA5')
  await p.waitForTimeout(100)
  assert.equal(await p.evaluate(() => window.__remocoes), 0)
  await p.locator('.js-cart-quantity-plus').first().click()
  await espera(p, () => window.__remocoes === 1)
  await espera(p, (texto) => document.querySelector('.n-toast')?.textContent === texto, AVISO_CUPOM)
  await p.waitForTimeout(100)
  assert.equal(await p.evaluate(() => window.__remocoes), 1)
  assert.equal(await p.locator('.js-coupon-applied').isVisible(), false)
  await p.locator('.js-cart-quantity-plus').first().click()
  await espera(p, () => document.querySelector('.js-cart-quantity-input').value === '3')
  await p.waitForTimeout(150)
  assert.equal(await p.evaluate(() => window.__remocoes), 1)
})

test('cupom VOLTA5: página que já abre com 2 peças e o cupom espera o script da loja', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  await p.route('**/loja-async.js', async (r) => {
    await new Promise((ok) => setTimeout(ok, 400))
    await r.fulfill({ contentType: 'text/javascript', body: `window.__remocoes = 0
      document.addEventListener('click', (e) => {
        const b = e.target.closest('.js-remove-coupon')
        if (b) { window.__remocoes++; b.closest('.js-coupon-applied').style.display = 'none' }
      })` })
  })
  await p.route('**/comprar/', async (r) => {
    const resposta = await r.fetch()
    const html = (await resposta.text())
      .replace(/(<div class="js-coupon-applied[^"]*") style="display: none;"/, '$1')
      .replace(/(<span class="js-coupon-applied-code-text[^"]*">)/, '$1VOLTA5')
      .replace('</head>', '<script src="/loja-async.js" async></script></head>')
    await r.fulfill({ response: resposta, body: html })
  })
  await p.goto(`${B}/comprar/`)
  await espera(p, () => window.__remocoes === 1)
  await espera(p, (texto) => document.querySelector('.n-toast')?.textContent === texto, AVISO_CUPOM)
})

test('cupom VOLTA5: página com 2 peças e cupom aplicado depois remove', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p)
  await p.waitForTimeout(100)
  assert.equal(await p.evaluate(() => window.__remocoes), 0)
  await aplicarCupom(p, 'VOLTA5', 150)
  await espera(p, () => window.__remocoes === 1)
  await espera(p, (texto) => document.querySelector('.n-toast')?.textContent === texto, AVISO_CUPOM)
  assert.equal(await p.locator('.js-coupon-applied').isVisible(), false)
})

test('cupom VOLTA5: com 2 peças e outro cupom, não remove', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p)
  await aplicarCupom(p, 'PROMO')
  await p.waitForTimeout(150)
  assert.equal(await p.evaluate(() => window.__remocoes), 0)
  assert.equal(await p.locator('.n-toast').count(), 0)
  assert.equal(await p.locator('.js-coupon-applied-code-text').textContent(), 'PROMO')
})

test('cupom VOLTA5: se a remoção falha, não entra em laço', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p, true)
  await aplicarCupom(p, 'VOLTA5')
  await espera(p, () => window.__remocoes === 1)
  await p.evaluate(() => {
    document.querySelector('.js-coupon-applied-code-text').textContent = 'VOLTA5'
    window.LS.data.cart = { subtotal: 25000, discount: 0, total: 25000 }
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
  })
  await p.waitForTimeout(150)
  assert.equal(await p.evaluate(() => window.__remocoes), 1)
  assert.equal(await p.locator('.js-coupon-applied-code-text').textContent(), 'VOLTA5')
  await p.locator('.js-cart-quantity-plus').first().click()
  await espera(p, () => window.__remocoes === 2)
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} })))
  await p.waitForTimeout(100)
  assert.equal(await p.evaluate(() => window.__remocoes), 2)
})

test('cupom VOLTA5: dois produtos com 1 unidade cada removem', async (t) => {
  await sacolaCom(t, [
    { add_to_cart: 104, 'variation[0]': 'G', quantity: 1 },
    { add_to_cart: 101, 'variation[0]': 'M', quantity: 1 }
  ])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p)
  await aplicarCupom(p, 'VOLTA5')
  await espera(p, () => window.__remocoes === 1)
  await espera(p, (texto) => document.querySelector('.n-toast')?.textContent === texto, AVISO_CUPOM)
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('[data-nbg-carrinho] .js-cart-quantity-input')].reduce((n, c) => n + Number(c.value), 0)), 2)
})

const capturarSacola = async (p, { falhar = false } = {}) => {
  const enviados = []
  await p.route('**/sacola', async (r) => {
    if (r.request().method() !== 'POST') return r.continue()
    try { enviados.push(JSON.parse(r.request().postData() || '{}')) } catch { enviados.push(null) }
    if (falhar) return r.abort().catch(() => {})
    await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }).catch(() => {})
  })
  return enviados
}
const esperarEnvio = async (lista, n = 1) => {
  for (let i = 0; i < 200 && lista.length < n; i++) await new Promise((ok) => setTimeout(ok, 20))
  assert.ok(lista.length >= n, `esperava ${n} envio(s), veio ${lista.length}`)
}
const adicionarNoHero = async (p, total = 1) => {
  await p.locator('.n-hero [data-opcao=G]').click()
  await p.locator('.n-hero [data-nbg-add]').click()
  await espera(p, (n) => document.querySelector('[data-nbg-contador]').textContent === String(n), total)
}

test('janelinha de cupom desligada não abre e não envia nada', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  await p.waitForTimeout(1200)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
  assert.deepEqual(enviados, [])
})

test('janelinha de cupom abre com 1 peça, não com 2, e mostra o conteúdo combinado', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  assert.equal(await p.locator('.n-cupom-janela .n-tag').textContent(), 'Peça na sacola')
  assert.equal(await p.locator('#n-cupom-titulo').textContent(), '5% OFF nessa peça')
  assert.equal(await p.locator('.n-cupom-texto').textContent(), 'Receba o cupom no seu WhatsApp. Ele ainda soma com os 5% do Pix.')
  assert.equal(await p.locator('.n-cupom-janela .n-btn').textContent(), 'Receber cupom no WhatsApp')
  assert.equal(await p.locator('.n-cupom-nao').textContent(), 'Agora não')
  assert.equal(await p.locator('.n-cupom-miudo').textContent(), 'Ao pedir o cupom, você aceita receber ofertas e lembretes da NBG Store pelo WhatsApp. Válido para 1 peça, 1 uso por cliente, desconto de até R$ 6,25.')
  assert.equal(await p.locator('.n-cupom-janela').getAttribute('aria-labelledby'), 'n-cupom-titulo')
  assert.deepEqual(await p.locator('.n-cupom-janela .n-btn').getAttribute('class'), 'n-btn n-btn-buy n-pixel-step')
  assert.ok(await janela.evaluate((d) => d.open))
  assert.deepEqual(enviados, [])
  const href = await p.locator('.n-cupom-janela .n-btn').getAttribute('href')
  const url = new URL(href)
  assert.equal(url.origin + url.pathname, 'https://wa.me/5511999999999')
  assert.match(url.searchParams.get('text'), /^Oi! Quero meu cupom da NBG Store\. Sacola: [ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/)

  // Com 2 peças não abre, mesmo com a opção ligada e sem ter visto a janelinha ainda
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p2 = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await adicionarNoHero(p2, 2)
  await p2.waitForTimeout(1200)
  assert.equal(await p2.locator('.n-cupom-janela').count(), 0)
})

test('janelinha: Esc fecha, devolve o foco e recarregar não reabre', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  await p.keyboard.press('Escape')
  await espera(p, () => !document.querySelector('.n-cupom-janela')?.open)
  assert.equal(await p.evaluate(() => document.activeElement?.hasAttribute('data-nbg-add')), true)
  await esvaziarSacola()
  await p.reload()
  await adicionarNoHero(p, 1)
  await p.waitForTimeout(1200)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
})

test('cupom: nada antes do toque, corpo exato, reenvio após mudança e sacola vazia', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  assert.deepEqual(enviados, [])
  const link = janela.locator('a.n-btn')
  const href = await link.getAttribute('href')
  const codigo = new URL(href).searchParams.get('text').match(/Sacola: ([A-Z2-9]{12})$/)?.[1]
  assert.match(codigo, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/)
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await esperarEnvio(enviados, 1)
  assert.deepEqual(enviados[0], { codigo, origem: 'janelinha', itens: [{ nome: 'Camiseta Oversized Doom', quantidade: 1 }] })
  assert.equal(await janela.evaluate((d) => d.open), false)
  await p.waitForTimeout(150)
  assert.equal(enviados.length, 1)

  await p.goto(`${B}/comprar/?cupom=1&servico=previa`)
  const resposta = p.waitForResponse((r) => r.url().endsWith('/comprar/') && r.request().method() === 'POST')
  await p.locator('.js-cart-quantity-plus').first().click()
  await resposta
  await espera(p, () => document.querySelector('.js-cart-quantity-input').value === '2')
  await p.waitForTimeout(2300)
  assert.equal(enviados.length, 2)
  assert.deepEqual(enviados[1], { codigo, origem: 'janelinha', itens: [{ nome: 'Camiseta Oversized Doom', quantidade: 2 }] })

  await p.locator('.js-cart-item-remove').first().click()
  await esperarEnvio(enviados, 3)
  assert.deepEqual(enviados[2], { codigo, origem: 'janelinha', itens: [] })
})

test('cliente logado: lembrete envia com e-mail e telefone; deslogado não tem esses atributos', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const topo = p.locator('[data-nbg-topo]')
  assert.equal(await topo.getAttribute('data-cliente-email'), null)
  assert.equal(await topo.getAttribute('data-cliente-telefone'), null)
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  await esperarEnvio(enviados, 1)
  assert.equal(enviados[0].origem, 'cadastro')
  assert.equal(enviados[0].email, 'cliente@exemplo.com')
  assert.equal(enviados[0].telefone, '55 11 99999-9999')
  assert.match(enviados[0].codigo, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/)
  assert.deepEqual(enviados[0].itens, [{ nome: 'Camiseta Oversized Doom', quantidade: 1 }])
  const guardado = await p.evaluate(() => JSON.stringify(Object.entries(localStorage)))
  assert.doesNotMatch(guardado, /cliente@exemplo|99999/)
  await p.waitForTimeout(150)
  assert.equal(enviados.length, 1)

  await sacolaCom(t, [])
  const p2 = await abrir(t, '/?lembrete=1&servico=previa', { reducedMotion: 'reduce' })
  assert.equal(await p2.locator('[data-nbg-topo]').getAttribute('data-cliente-email'), null)
  assert.equal(await p2.locator('[data-nbg-topo]').getAttribute('data-cliente-telefone'), null)
  const enviados2 = await capturarSacola(p2)
  await adicionarNoHero(p2, 1)
  await p2.waitForTimeout(500)
  assert.deepEqual(enviados2, [])
})

test('serviço fora do ar não quebra a janelinha nem o link', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=fora', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p, { falhar: true })
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  const link = janela.locator('a.n-btn')
  assert.match(await link.getAttribute('href'), /^https:\/\/wa\.me\/5511999999999\?text=/)
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await esperarEnvio(enviados, 1)
  assert.equal(await janela.evaluate((d) => d.open), false)
  assert.equal(await link.getAttribute('target'), '_blank')
  assert.equal(await link.getAttribute('rel'), 'noopener')
})

test('modo de teste pela URL liga a janelinha e ?nbg-teste-cupom=0 apaga', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?nbg-teste-cupom=1&servico=previa', { reducedMotion: 'reduce' })
  assert.equal(await p.evaluate(() => localStorage.getItem('nbg-teste')), '1')
  await adicionarNoHero(p, 1)
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  await p.keyboard.press('Escape')
  await espera(p, () => !document.querySelector('.n-cupom-janela')?.open)
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k !== 'nbg-teste') localStorage.removeItem(k) })
  await esvaziarSacola()
  await p.goto(`${B}/?servico=previa`)
  await adicionarNoHero(p, 1)
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  await p.goto(`${B}/?nbg-teste-cupom=0&servico=previa`)
  assert.equal(await p.evaluate(() => localStorage.getItem('nbg-teste')), null)
  await p.evaluate(() => localStorage.clear())
  await esvaziarSacola()
  await p.reload()
  await adicionarNoHero(p, 1)
  await p.waitForTimeout(1200)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
})

test('janelinha de cupom cabe em 390 px sem rolagem lateral', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  await adicionarNoHero(p, 1)
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  const m = await p.evaluate(() => {
    const d = document.querySelector('.n-cupom-janela')
    const r = d.getBoundingClientRect()
    const cs = getComputedStyle(d)
    return {
      scroll: document.documentElement.scrollWidth, tela: innerWidth,
      esquerda: r.left, direita: r.right, base: Math.round(r.bottom), altura: innerHeight,
      bordaTopo: cs.borderTopWidth, bordaEsq: cs.borderLeftWidth,
      titulo: getComputedStyle(document.querySelector('#n-cupom-titulo')).fontSize,
      botao: d.querySelector('.n-btn').getBoundingClientRect().height,
      fechar: d.querySelector('.n-cupom-x').getBoundingClientRect().height,
      nao: d.querySelector('.n-cupom-nao').getBoundingClientRect().height
    }
  })
  assert.ok(m.scroll <= m.tela, 'rola de lado')
  assert.ok(m.esquerda >= 0 && m.direita <= m.tela)
  assert.ok(Math.abs(m.base - m.altura) <= 1, 'presa embaixo')
  assert.equal(m.bordaEsq, '0px')
  assert.equal(m.bordaTopo, '2px')
  assert.equal(m.titulo, '28px')
  assert.ok(m.botao >= 56)
  assert.ok(m.fechar >= 44 && m.nao >= 44)
})

test('a loja falsa e a sacola falam por LS.cart.items, não por LS.data.cart.items', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  assert.deepEqual(Object.keys(await p.evaluate(() => window.LS.data.cart)).sort(), ['discount', 'shipping', 'subtotal', 'total'])
  const item = await p.evaluate(() => window.LS.cart.items[0])
  assert.deepEqual(Object.keys(item).sort(), ['id', 'item_id', 'name', 'quantity'])
  assert.notEqual(item.id, item.item_id)
  assert.equal(item.item_id, Number(await p.locator('.n-citem').first().getAttribute('data-item-id')))
})

test('sacola: segunda peça igual e segunda diferente vão com a quantidade certa', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/camisetas/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await p.evaluate(() => { window.LS.data.cart.items = [{ name: 'Lixo', quantity: 99 }] })
  const cards = p.locator('.n-pcard')
  const card = cards.first()
  const nome = (await card.locator('h3 a').textContent()).trim()
  await card.locator('[data-opcao=G]').click()
  await card.locator('[data-nbg-add]').click()
  await espera(p, () => document.querySelector('[data-nbg-contador]').textContent === '1')
  await esperarEnvio(enviados, 1)
  assert.deepEqual(enviados[0].itens, [{ nome, quantidade: 1 }])
  await espera(p, () => !document.querySelector('.n-pcard [data-nbg-add]').nOcupado)
  await card.locator('[data-nbg-add]').click()
  await espera(p, () => document.querySelector('[data-nbg-contador]').textContent === '2')
  await esperarEnvio(enviados, 2)
  assert.deepEqual(enviados[1].itens, [{ nome, quantidade: 2 }])
  const outro = cards.nth(1)
  const nome2 = (await outro.locator('h3 a').textContent()).trim()
  await outro.locator('[data-opcao=G]').click()
  await outro.locator('[data-nbg-add]').click()
  await espera(p, () => document.querySelector('[data-nbg-contador]').textContent === '3')
  await esperarEnvio(enviados, 3)
  assert.deepEqual(enviados[2].itens, [{ nome, quantidade: 2 }, { nome: nome2, quantidade: 1 }])
})

test('sacola: duas mudanças seguidas geram um envio só', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/camisetas/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  const cards = p.locator('.n-pcard')
  const nomes = []
  for (const i of [0, 1]) {
    const card = cards.nth(i)
    nomes.push((await card.locator('h3 a').textContent()).trim())
    await card.locator('[data-opcao=G]').click()
    await card.locator('[data-nbg-add]').click()
  }
  await espera(p, () => document.querySelector('[data-nbg-contador]').textContent === '2')
  await esperarEnvio(enviados, 1)
  await p.waitForTimeout(2500)
  assert.equal(enviados.length, 1)
  assert.deepEqual(enviados[0].itens, nomes.map((nome) => ({ nome, quantidade: 1 })))
})

test('sacola: remover na página da sacola envia a lista sem a peça', async (t) => {
  await sacolaCom(t, [
    { add_to_cart: 104, 'variation[0]': 'G', quantity: 1 },
    { add_to_cart: 101, 'variation[0]': 'M', quantity: 1 }
  ])
  const p = await abrir(t, '/comprar/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  const linhas = await p.locator('.n-citem').evaluateAll((ls) => ls.map((l) => ({
    nome: l.querySelector('.n-citem-nome').textContent.trim(),
    quantidade: Number(l.querySelector('.js-cart-quantity-input').value)
  })))
  assert.equal(linhas.length, 2)
  await p.locator('.js-cart-item-remove').first().click()
  await esperarEnvio(enviados, 1)
  assert.deepEqual(enviados[0].itens, linhas.slice(1))
  assert.equal(await p.evaluate(() => window.LS.cart.items.length), 2)
})

test('sacola: sair da página antes dos 2 s envia uma vez o que esperava', async (t) => {
  await sacolaCom(t, [])
  const antes = (await (await fetch(`${B}/sacola`)).json()).length
  const p = await abrir(t, '/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  await adicionarNoHero(p, 1)
  await p.goto(`${B}/contato/?lembrete=1&cliente=1&servico=previa`)
  await p.waitForTimeout(2500)
  const sacolas = (await (await fetch(`${B}/sacola`)).json()).slice(antes)
  assert.equal(sacolas.length, 1, JSON.stringify(sacolas))
  assert.equal(sacolas[0].origem, 'cadastro')
  assert.deepEqual(sacolas[0].itens, [{ nome: 'Camiseta Oversized Doom', quantidade: 1 }])
})

test('janelinha: espera os itens chegarem e para de tentar depois de 2 s', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p.evaluate(() => {
    const original = window.LS.addToCartEnhanced
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo, erro) => original(form, a, b, c, d, () => {
      const itens = window.LS.cart.items
      window.LS.cart.items = []
      certo()
      setTimeout(() => { window.LS.cart.items = itens }, 700)
    }, erro)
  })
  await p.locator('.n-hero [data-opcao=G]').click()
  await p.locator('.n-hero [data-nbg-add]').click()
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  await sacolaCom(t, [])
  const p2 = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p2.evaluate(() => {
    const original = window.LS.addToCartEnhanced
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo, erro) => original(form, a, b, c, d, () => {
      window.LS.cart.items = []
      certo()
    }, erro)
  })
  await p2.locator('.n-hero [data-opcao=G]').click()
  await p2.locator('.n-hero [data-nbg-add]').click()
  await p2.waitForTimeout(2600)
  assert.equal(await p2.locator('.n-cupom-janela').count(), 0)
})

test('lembrete: dados do cliente só na sacola, buscados uma vez e apagados do DOM', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const buscas = []
  p.on('request', (r) => { if (r.method() === 'GET' && new URL(r.url()).pathname === '/comprar/') buscas.push(r) })
  const topo = p.locator('[data-nbg-topo]')
  assert.equal(await topo.getAttribute('data-cliente-email'), null)
  assert.equal(await topo.getAttribute('data-cliente-telefone'), null)
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  await esperarEnvio(enviados, 1)
  assert.equal(buscas.length, 1)
  assert.equal(enviados[0].origem, 'cadastro')
  assert.equal(enviados[0].email, 'cliente@exemplo.com')
  assert.equal(await topo.getAttribute('data-cliente-email'), null)
  // Próxima mudança reaproveita a memória: não busca de novo
  await p.evaluate(() => {
    window.LS.cart.items = [{ id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 2 }]
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
  })
  await esperarEnvio(enviados, 2)
  assert.equal(buscas.length, 1)
  // pageshow persistido esquece os dados e busca de novo quando precisar
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await p.evaluate(() => document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} })))
  await esperarEnvio(enviados, 3)
  assert.equal(buscas.length, 2)

  // Sem cliente logado: busca uma vez para saber, não envia nada e não repete
  await sacolaCom(t, [])
  const p2 = await abrir(t, '/?lembrete=1&cliente=0&servico=previa', { reducedMotion: 'reduce' })
  const buscas2 = []
  p2.on('request', (r) => { if (r.method() === 'GET' && new URL(r.url()).pathname === '/comprar/') buscas2.push(r) })
  const enviados2 = await capturarSacola(p2)
  await adicionarNoHero(p2, 1)
  await p2.waitForTimeout(2300)
  assert.equal(buscas2.length, 1)
  assert.deepEqual(enviados2, [])
  await p2.evaluate(() => {
    window.LS.cart.items = [{ id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 2 }]
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
  })
  await p2.waitForTimeout(2300)
  assert.equal(buscas2.length, 1)
  assert.deepEqual(enviados2, [])
})

test('cupom: quem pede logado zera a sacola cadastro e depois só atualiza a janelinha', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  await esperarEnvio(enviados, 1)
  assert.equal(enviados[0].origem, 'cadastro')
  const cadastro = enviados[0].codigo
  const link = p.locator('.n-cupom-janela a.n-btn')
  const codigo = new URL(await link.getAttribute('href')).searchParams.get('text').match(/Sacola: ([A-Z2-9]{12})$/)?.[1]
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await esperarEnvio(enviados, 3)
  const janelinha = enviados.find((e) => e.origem === 'janelinha')
  assert.equal(janelinha.codigo, codigo)
  assert.deepEqual(janelinha.itens, [{ nome: 'Camiseta Oversized Doom', quantidade: 1 }])
  const zerado = enviados[2]
  assert.deepEqual(zerado, { codigo: cadastro, origem: 'cadastro', itens: [], email: 'cliente@exemplo.com', telefone: '55 11 99999-9999' })
  await p.evaluate(() => {
    window.LS.cart.items = [{ id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 2 }]
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
  })
  await esperarEnvio(enviados, 4)
  await p.waitForTimeout(150)
  assert.equal(enviados.length, 4)
  assert.equal(enviados[3].origem, 'janelinha')
  assert.deepEqual(enviados[3].itens, [{ nome: 'Camiseta Oversized Doom', quantidade: 2 }])
  assert.equal(enviados.filter((e) => e.origem === 'cadastro').length, 2)
})

test('janelinha: toque no espaço branco de dentro não fecha, só fora do retângulo', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  const caixa = await janela.boundingBox()
  await p.mouse.click(caixa.x + 10, caixa.y + caixa.height / 2)
  assert.equal(await janela.evaluate((d) => d.open), true)
  await p.mouse.click(Math.max(1, caixa.x - 20), Math.max(1, caixa.y - 20))
  await espera(p, () => !document.querySelector('.n-cupom-janela')?.open)
})

test('janelinha: toque envia o mesmo código do link mesmo com localStorage bloqueado', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', {
    reducedMotion: 'reduce',
    init: () => { Storage.prototype.setItem = () => { throw new Error('bloqueado') } }
  })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  const link = janela.locator('a.n-btn')
  const href = await link.getAttribute('href')
  const codigo = new URL(href).searchParams.get('text').match(/Sacola: ([A-Z2-9]{12})$/)?.[1]
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await esperarEnvio(enviados, 1)
  assert.equal(enviados[0].codigo, codigo)
})

test('sacola: última peça com linha ainda em 1 no evento envia lista vazia, também no pagehide', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await p.evaluate(() => {
    document.addEventListener('cart.updated', () => {
      const campo = document.querySelector('.js-cart-quantity-input')
      sessionStorage.setItem('__evento', JSON.stringify({ campo: campo?.value, linha: Boolean(document.querySelector('.n-citem')), subtotal: window.LS.data.cart.subtotal }))
    }, { once: true })
  })
  await Promise.all([
    p.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    p.locator('.js-cart-item-remove').first().click()
  ])
  await esperarEnvio(enviados, 1)
  for (let i = 0; i < 100 && !enviados.some((e) => e.origem === 'cadastro' && e.itens.length === 0); i++) await p.waitForTimeout(20)
  assert.ok(enviados.some((e) => e.origem === 'cadastro' && e.itens.length === 0))
  assert.deepEqual(JSON.parse(await p.evaluate(() => sessionStorage.getItem('__evento'))), { campo: '1', linha: true, subtotal: 0 })

  // pagehide antes do temporizador também manda vazio
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p2 = await abrir(t, '/comprar/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados2 = await capturarSacola(p2)
  await p2.evaluate(() => {
    window.LS.data.cart = { ...window.LS.data.cart, subtotal: 0 }
    document.dispatchEvent(new CustomEvent('cart.updated', { detail: null }))
    return new Promise((pronto) => setTimeout(() => { window.dispatchEvent(new PageTransitionEvent('pagehide')); pronto() }, 20))
  })
  await esperarEnvio(enviados2, 1)
  assert.deepEqual(enviados2[0].itens, [])
})

test('sacola: abrir a página com peça envia a peça, mesmo com o subtotal da loja em 0', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  assert.equal(await p.evaluate(() => window.LS.data.cart.subtotal), 0)
  await esperarEnvio(enviados, 1)
  assert.equal(enviados[0].itens.length, 1)
})

test('sacola: dados do cliente saem do DOM ao abrir, mesmo com cupom pedido e janelinha desligada', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/?cupom=0&lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  await p.evaluate(() => localStorage.setItem('nbg-sacola-codigo', JSON.stringify({ codigo: 'ABCDEFGH2345', data: Date.now(), pedido: true })))
  assert.match(await (await p.request.get(`${B}/comprar/?cupom=0&lembrete=1&cliente=1&servico=previa`)).text(), /data-cliente-email/)
  await p.goto(`${B}/comprar/?cupom=0&lembrete=1&cliente=1&servico=previa`)
  assert.equal(await p.locator('[data-cliente-email],[data-cliente-telefone]').count(), 0)
})

test('lembrete: sacola lenta para responder não perde o envio', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await p.route('**/comprar/', async (rota) => {
    if (rota.request().method() === 'GET') await new Promise((r) => setTimeout(r, 2600))
    await rota.continue()
  })
  await adicionarNoHero(p, 1)
  for (let i = 0; i < 300 && !enviados.length; i++) await p.waitForTimeout(20)
  assert.equal(enviados.length, 1)
  assert.equal(enviados[0].origem, 'cadastro')
})

test('cupom: pedido enquanto os dados do cliente ainda chegam não cria a sacola cadastro', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await p.route('**/comprar/', async (rota) => {
    if (rota.request().method() === 'GET') await new Promise((r) => setTimeout(r, 3500))
    await rota.continue()
  })
  await adicionarNoHero(p, 1)
  const link = p.locator('.n-cupom-janela a.n-btn')
  await link.waitFor({ state: 'visible' })
  await p.waitForTimeout(2300)
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await p.waitForTimeout(2500)
  assert.deepEqual(enviados.map((e) => e.origem), ['janelinha'])
})

test('sacola: abrir a página agenda envio e cobre sugestão adicionada com recarregamento', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p = await abrir(t, '/comprar/?lembrete=1&cliente=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await p.locator('.n-up-card [data-nbg-add]').first().click()
  await p.locator('.n-folha [data-opcao=G]').click()
  await p.locator('.n-folha .n-btn-buy').click()
  for (let i = 0; i < 300 && !enviados.some((e) => Array.isArray(e.itens) && e.itens.length === 2); i++) await p.waitForTimeout(20)
  assert.ok(enviados.some((e) => Array.isArray(e.itens) && e.itens.length === 2), JSON.stringify(enviados))
})

test('janelinha: antes 0 e 1 peça; antes 1 com lista atrasada não abre', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/produtos/oversized-scorpion/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p.locator('.n-buybox [data-opcao=G]').click()
  await p.locator('[data-qtd="1"]').click()
  await p.locator('.n-buybox [data-nbg-add]').click()
  await p.waitForTimeout(1200)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)

  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 1 }])
  const p2 = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p2.evaluate(() => {
    const original = window.LS.addToCartEnhanced
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo, erro) => original(form, a, b, c, d, () => {
      const novos = window.LS.cart.items
      window.LS.cart.items = [{ id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 1 }]
      certo()
      setTimeout(() => { window.LS.cart.items = novos }, 700)
    }, erro)
  })
  await p2.locator('.n-hero [data-opcao=G]').click()
  await p2.locator('.n-hero [data-nbg-add]').click()
  await p2.waitForTimeout(1300)
  assert.equal(await p2.locator('.n-cupom-janela').count(), 0)
})

test('janelinha: foco visível do botão principal fica por dentro do recorte', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  await p.waitForTimeout(500)
  // Foco por teclado de verdade, para casar :focus-visible
  await p.locator('.n-cupom-x').focus()
  await p.keyboard.press('Tab')
  await p.waitForTimeout(100)
  const foco = await p.evaluate(() => {
    const b = document.querySelector('.n-cupom-janela .n-btn')
    const cs = getComputedStyle(b)
    return { ativo: document.activeElement === b, visivel: b.matches(':focus-visible'), offset: parseFloat(cs.outlineOffset), estilo: cs.outlineStyle, largura: parseFloat(cs.outlineWidth) }
  })
  assert.equal(foco.ativo, true)
  assert.equal(foco.visivel, true)
  assert.notEqual(foco.estilo, 'none')
  assert.ok(foco.largura > 0)
  assert.ok(foco.offset < 0, JSON.stringify(foco))
})

test('janelinha: dois pedidos em andamento seguram a abertura e cancelam o tempo de 1 s', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/camisetas/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p.evaluate(() => {
    const itens = [
      { id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 1 },
      { id: 2, item_id: 2, name: 'Camiseta Oversized Ciclope', quantity: 1 }
    ]
    let n = 0
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo) => {
      const meu = n++
      setTimeout(() => {
        window.LS.cart.items = itens.slice(0, meu + 1)
        window.LS.data.cart = { ...window.LS.data.cart, subtotal: 12500 * (meu + 1) }
        document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
        certo()
      }, meu === 0 ? 100 : 900)
    }
    const cards = [...document.querySelectorAll('.n-pcard')]
    for (const card of cards.slice(0, 2)) {
      card.querySelector('[data-opcao=G]').click()
      card.querySelector('[data-nbg-add]').click()
    }
  })
  await p.waitForTimeout(400)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
  await p.waitForTimeout(1000)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
})

test('janelinha: duas peças juntas com a lista atrasada não abre', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/camisetas/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p.evaluate(() => {
    window.LS.addToCartEnhanced = (form, a, b, c, d, certo) => setTimeout(() => {
      window.LS.cart.items = [{ id: 1, item_id: 1, name: 'Camiseta Oversized Doom', quantity: 1 }]
      document.dispatchEvent(new CustomEvent('cart.updated', { detail: {} }))
      certo()
    }, 100)
    for (const card of [...document.querySelectorAll('.n-pcard')].slice(0, 2)) {
      card.querySelector('[data-opcao=G]').click()
      card.querySelector('[data-nbg-add]').click()
    }
  })
  await p.waitForTimeout(1500)
  assert.equal(await p.locator('.n-cupom-janela').count(), 0)
})

test('janelinha: fechar devolve o foco ao botão que adicionou, mesmo vindo da folha', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  await p.locator('.n-hero [data-nbg-add]').click()
  await p.locator('.n-folha [data-opcao=G]').click()
  await p.locator('.n-folha .n-btn-buy').click()
  await p.locator('.n-cupom-janela').waitFor({ state: 'visible' })
  await p.keyboard.press('Escape')
  await espera(p, () => !document.querySelector('.n-cupom-janela')?.open)
  assert.equal(await p.evaluate(() => document.activeElement?.matches('.n-hero [data-nbg-add]')), true)
})

test('janelinha desligada depois do pedido não envia mais atualização janelinha', async (t) => {
  await sacolaCom(t, [])
  const p = await abrir(t, '/?cupom=1&servico=previa', { reducedMotion: 'reduce' })
  const enviados = await capturarSacola(p)
  await adicionarNoHero(p, 1)
  const janela = p.locator('.n-cupom-janela')
  await janela.waitFor({ state: 'visible' })
  const link = janela.locator('a.n-btn')
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()))
  await link.click()
  await esperarEnvio(enviados, 1)
  await p.goto(`${B}/?cupom=0&servico=previa`)
  await adicionarNoHero(p, 2)
  await p.waitForTimeout(2300)
  assert.equal(enviados.length, 1)
})

test('aviso de WhatsApp aparece só na página de criar conta', async (t) => {
  const p = await abrir(t, '/account/register/', { reducedMotion: 'reduce' })
  const aviso = 'Ao informar seu telefone, você concorda em receber mensagens da NBG Store pelo WhatsApp sobre seu pedido e ofertas.'
  assert.equal(await p.getByText(aviso, { exact: true }).count(), 1)
  assert.ok(await p.getByText(aviso, { exact: true }).isVisible())
  await p.goto(`${B}/account/login/`)
  assert.equal(await p.getByText(aviso, { exact: true }).count(), 0)
})

test('cupom VOLTA5: se a primeira remoção falha, tenta de novo e avisa uma vez', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p, true)
  await p.evaluate((aviso) => {
    window.__avisos = 0
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.tagName === 'SPAN' && n.textContent === aviso) window.__avisos++
    }).observe(document.body, { childList: true, subtree: true })
    document.addEventListener('click', (e) => {
      const botao = e.target.closest('.js-remove-coupon')
      if (botao && window.__remocoes > 1) botao.closest('.js-coupon-applied').style.display = 'none'
    })
  }, AVISO_CUPOM)
  await aplicarCupom(p, 'VOLTA5')
  await espera(p, () => window.__remocoes === 1)
  await espera(p, () => window.__remocoes === 2)
  await espera(p, () => document.querySelector('.js-coupon-applied').style.display === 'none')
  await p.waitForTimeout(150)
  assert.deepEqual(await p.evaluate(() => [window.__remocoes, window.__avisos]), [2, 1])
})

test('cupom VOLTA5: com todas as remoções falhando, para depois de 3 tentativas', async (t) => {
  await sacolaCom(t, [{ add_to_cart: 104, 'variation[0]': 'G', quantity: 2 }])
  const p = await abrir(t, '/comprar/', { reducedMotion: 'reduce' })
  await cupomFalso(p, true)
  await aplicarCupom(p, 'VOLTA5')
  await p.waitForFunction(() => window.__remocoes === 3, null, { timeout: 8000 })
  await p.waitForTimeout(2300)
  assert.equal(await p.evaluate(() => window.__remocoes), 3)
  assert.equal(await p.locator('.js-coupon-applied').isVisible(), true)
})
