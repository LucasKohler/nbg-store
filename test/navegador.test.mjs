// Os cenários do proposal que só existem no navegador, contra a prévia. Usa o Chrome instalado.
import { test, before, after } from 'node:test'
import assert from 'node:assert'
import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { chromium } from 'playwright-core'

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
  const contexto = await chrome.newContext({ viewport: { width: 1440, height: 900 }, ...op })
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

test('escolher um lutador troca nome, foto, cor, preço e tamanhos', async (t) => {
  const p = await abrir(t, '/')
  await p.evaluate(() => { const a = document.querySelectorAll('.n-fighter')[5]; a.dataset.centavos = 20000 })
  await p.locator('.n-fighter').nth(5).click()
  await espera(p, () => document.querySelector('[data-hero=gigante]').textContent === 'Sub-Zero')
  await espera(p, () => document.querySelector('.n-hero [data-preco]').textContent === 'R$ 200,00')
  assert.match(await p.locator('[data-hero=img]').getAttribute('src'), /subzero/)
  assert.equal(await p.locator('[data-hero=visual]').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(23, 102, 194)')
  assert.equal(await p.locator('.n-hero-copy').getAttribute('data-produto'), '106')
  assert.equal(await p.locator('.n-hero [data-opcao]').count(), 7)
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
  assert.match(decodeURIComponent(pedidos[0]), /101[\s\S]*G/)
})

test('com menos movimento o conteúdo aparece e nada anima', async (t) => {
  const p = await abrir(t, '/', { reducedMotion: 'reduce' })
  assert.equal(await p.locator('.n-espera').count(), 0)
  await p.locator('.n-fighter').nth(2).click()
  assert.equal(await p.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).length), 0)
  await espera(p, () => document.querySelector('[data-hero=gigante]').textContent === 'Tanjiro')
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
  assert.match(await selo.textContent(), /10% OFF a partir de 2 peças/)
})
