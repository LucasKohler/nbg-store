// Monta as páginas do tema fora da Nuvemshop, com o mesmo Twig e dados de mentira.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import Twig from 'twig'
import * as dados from './dados.mjs'

export const CAMADA = join(dirname(fileURLToPath(import.meta.url)), '..', 'camada')
export const FONTES = 'https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@75..150,800..900&family=Hanken+Grotesk:wght@400;500;600;700;800&family=Space+Mono:wght@700&display=swap'
const SCHEMA = /\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/

const tpls = readdirSync(CAMADA, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.tpl'))
export const schemas = {}
const texto = (v) => (v == null ? '' : String(v))
const estatico = (c) => `/static/${c}`
const centavos = (v) => (Number(v) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, '')

// Na Nuvemshop o replace é (de, para); com lista a seção some da página sem aviso
Twig.extendFilter('replace', (v, [de, para]) => { if (typeof de !== 'string') throw new Error('replace com lista não funciona na Nuvemshop'); return texto(v).split(de).join(texto(para)) })
Twig.extendFilter('money', centavos)
Twig.extendFilter('static_url', estatico)
Twig.extendFilter('product_image_url', (img) => (img ? estatico(`images/nbg/${img.arquivo}`) : ''))
Twig.extendFilter('resolve_media', (img) => ({ sourceUrl: img }))
Twig.extendFilter('is_external', (u) => /^https?:/.test(texto(u)))
Twig.extendFilter('take', (lista, [n]) => (lista ? [...lista].slice(0, n) : []))
Twig.extendFilter('block_attributes', (b) => `data-block-id="${b.id}"`)
Twig.extendFunction('component', (nome, op = {}) => {
  const k = op.container_classes || {}
  const t = op.text_classes || {}
  const { carrinho } = atual
  if (nome === 'cart-totals') {
    // Mesmo encaixe de caixas que a Nuvemshop devolve: todas as linhas dentro de uma só
    return `<div class="cart-totals-container"><div class="cart-subtotals-container ${k.subtotals}">
      <div class="cart-subtotal ${t.subtotal}"><span>Subtotal (sem frete):</span><span class="js-cart-subtotal ${t.subtotals_prices}">${centavos(carrinho.subtotal)}</span></div>
      <div class="js-total-promotions cart-promotions"${carrinho.desconto ? '' : ' style="display:none"'}><span class="js-total-promotions-detail-row cart-promotion-detail ${t.discounts_row}"><span>Promoção em todos os produtos comprando mais de uma peça:</span><span class="js-cart-discount ${t.discounts_price}">-${centavos(carrinho.desconto)}</span></span></div></div>
      <div class="js-cart-total-container cart-totals-container ${k.totals}"><div class="cart-total ${t.total}"><span>Total:</span><span class="js-cart-total ${t.total_price}">${centavos(carrinho.total)}</span></div><div class="${t.payment_discount_price}">Ou <span class="js-payment-discount-price-cart">${centavos(Math.round(carrinho.total * (100 - dados.regras.pix) / 100))}</span> com Pix</div></div></div>`
  }
  if (nome === 'nubesdk-slot') return '<div class="js-visible-on-cart-filled js-nubesdk-slot"></div>'
  if (nome === 'coupon-input') return `<div class="${k.container}" data-store="coupon-input"><div class="js-coupon-applied ${k.applied_row}" style="display: none;"><span class="js-coupon-applied-code-text ${k.applied_code}"></span><button type="button" class="js-remove-coupon ${k.remove_button}">Excluir cupom</button></div><details class="${k.content}"><summary class="${k.toggle}"><span class="${k.toggle_label}">Tem um cupom?</span></summary><div class="js-coupon-form ${k.form}"><div class="${k.input_wrapper}"><input class="js-coupon-input ${k.input}" aria-label="Cupom"><button type="button" class="js-apply-coupon ${k.apply_button}">Aplicar</button></div></div><p class="${k.error}" style="display:none"></p></details></div>`
  if (nome === 'price-filter') return `<div class="${op.group_class}"><div class="n-cep-row"><input type="number" placeholder="De" aria-label="Preço de"><input type="number" placeholder="Até" aria-label="Preço até"><button type="button" class="${op.button_class}">OK</button></div></div>`
  return ''
})

for (const id of tpls) {
  const fonte = readFileSync(join(CAMADA, id), 'utf8')
  const s = fonte.match(SCHEMA)
  if (s) schemas[id] = JSON.parse(s[1])
  // block_attributes já é HTML na Nuvemshop; aqui precisa do raw por causa do escape
  Twig.twig({ id, data: fonte.replace(SCHEMA, '').replace(/\{%\s*paginate[^%]*%\}/g, '').replaceAll('| block_attributes', '| block_attributes | raw').replace(/\{\{ component\(([\s\S]*?)\) \}\}/g, '{{ component($1) | raw }}').trim(), allowInlineIncludes: true, autoescape: true, rethrow: true })
}

let atual = {}
const padroes = (schema, dado = {}) => {
  const s = {}
  for (const c of schema?.settings || []) if (c.id) s[c.id] = c.default ?? null
  Object.assign(s, dado)
  for (const c of schema?.settings || []) {
    if (c.setting_type === 'product_list') s[c.id] = atual.listas[atual.secao] || (s[c.id] ? dados.produtos.slice(7, 11) : null)
  }
  return s
}
const secao = (id, def, ctx) => {
  atual.secao = def.type
  const arquivo = `sections/${def.type}.tpl`
  if (!schemas[arquivo]) return `<section class="ns-section"><p>[${def.type} nativo do Ipanema]</p></section>`
  const blocos = (def.block_order || []).map((b) => ({ id: b, type: def.blocks[b].type, settings: padroes(schemas[`blocks/${def.blocks[b].type}.tpl`], def.blocks[b].settings) }))
  const html = Twig.twig({ ref: arquivo }).render({ ...ctx, section: { id, type: def.type, settings: padroes(schemas[arquivo], def.settings), blocks: blocos } })
  return `<section id="ns-section-${id}" class="ns-section ${schemas[arquivo].class || ''}">${html}</section>`
}

export const somar = (itens) => {
  const linhas = itens.map(({ produto, variante, quantidade, linha }) => ({
    id: linha ?? variante.id, variant_id: variante.id, product: produto, url: produto.url, short_name: produto.name, short_variant_name: [variante.option0, variante.option1, variante.option2].filter(Boolean).join(' · '),
    featured_image: produto.featured_image, quantity: quantidade, subtotal: variante.price_number_raw * quantidade, compare_at_price_subtotal: 0
  }))
  const subtotal = linhas.reduce((n, l) => n + l.subtotal, 0)
  const pecas = linhas.reduce((n, l) => n + l.quantity, 0)
  const [, pct] = dados.regras.faixas.findLast(([q]) => pecas >= q) || [0, 0]
  const desconto = Math.round(subtotal * pct / 100)
  return { items: linhas, items_count: pecas, subtotal, desconto, total: subtotal - desconto, currency: 'BRL', checkout_enabled: true, promotional_discount: { promotions_applied: desconto ? [{ name: `${pct}% OFF` }] : [] },
    shipping_zipcode: dados.regras.cep, free_shipping: { min_price_free_shipping: dados.regras.frete ? { is_free: true, min_price_raw: dados.regras.frete, min_price: centavos(dados.regras.frete) } : null } }
}

/** pagina: nome do arquivo em templates/pages. op: { product, products, query, itens, page, casar, lutadores, links, linkKit, settings, customer, loja, semLsItens } */
export function pagina(nome, op = {}) {
  const template = nome
  const carrinho = somar(op.itens || [])
  const lut = op.lutadores || dados.destaques
  atual = { carrinho, listas: { 'nbg-lutadores': op.casar === false ? [] : lut, 'nbg-kit': [dados.kit], 'nbg-sacola': [dados.produtos[4], dados.produtos[7]] } }
  const products = op.products || dados.produtos.slice(0, 9)
  const ctx = {
    template, store: { ...dados.loja, ...(op.loja || {}) }, menus: dados.menus, cart: carrinho, settings: { payments: dados.pagamentos, nbg_frete_sul_sudeste: dados.regras.regional ? '250' : '', ...op.settings }, categories: op.categorias || dados.categorias, customer: op.customer || null, sections: { primary: { products: dados.produtos } }, products, query: op.query || '',
    category: { ...dados.categoria, products_count: nome === 'category' ? products.length : 0 }, product_filters: dados.filtros, has_applied_filters: false,
    sort_methods: ['user', 'best-selling', 'created-descending', 'price-ascending', 'price-descending', 'alpha-ascending'], sort_by: 'user',
    pages: op.pages || { amount: 3, current: 1, previous: null, next: '?page=2', numbers: [1, 2, 3].map((n) => ({ number: n, url: `?page=${n}`, selected: n === 1 })) },
    breadcrumbs: nome === 'product' ? [{ name: 'Camisetas', url: '/camisetas/' }, { last: true }] : [], page: op.page || {}, contact: null, result: null
  }
  if (nome === 'product') ctx.product = op.product || dados.produtos[0]
  if (nome === 'product') ctx.product = { ...ctx.product, category: { ...ctx.product.category, products: dados.produtos.slice(3, 9) } }
  const arquivo = join(CAMADA, 'templates/pages', `${nome}.json`)
  if (!existsSync(arquivo)) throw new Error(`Página sem template: ${nome}`)
  const modelo = JSON.parse(readFileSync(arquivo, 'utf8'))
  if (nome === 'home' && op.casar !== false) {
    const l = modelo.sections.lutadores
    if (op.links) l.block_order.sort()
    l.block_order.forEach((b, i) => { l.blocks[b].settings.link = op.links ? op.links[i] || '' : lut[i].url })
  }
  if (nome === 'home' && op.automatico) modelo.sections.lutadores.settings.automatico = true
  if (nome === 'home' && op.linkKit) modelo.sections.kit.settings.link = op.linkKit
  // o topo é montado por último para o atual.secao não vazar; a ordem na página é a normal
  const corpo = modelo.order.map((id) => secao(id, modelo.sections[id], ctx)).join('\n')
  const itensLs = carrinho.items.map((i) => ({ id: i.variant_id, item_id: i.id, name: i.short_name, quantity: i.quantity }))
  const previa = { itens: op.semLsItens ? null : itensLs, semLsItens: Boolean(op.semLsItens), cart: { subtotal: carrinho.subtotal, discount: carrinho.desconto, total: carrinho.total, shipping: 0 } }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prévia · ${nome}</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTES}"><style>body{margin:0}@view-transition{navigation:auto}</style><link rel="stylesheet" href="/static/css/nbg.css"></head>
<body class="template-${nome.replace('/', '-')}" data-nbg-previa><script>window.__nbgPrevia=${JSON.stringify(previa).replace(/</g, '\\u003c')}</script><header class="js-header header">${secao('topo', { type: 'nbg-topo' }, ctx)}</header>
<main id="MainContent">${corpo}</main><footer>${secao('rodape', { type: 'nbg-rodape' }, ctx)}</footer>
<script src="/loja-falsa.js"></script><script src="/static/js/nbg.js" defer></script></body></html>`
}
export { dados }
