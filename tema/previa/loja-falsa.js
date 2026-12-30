/* Imita, só na prévia, as funções da Nuvemshop (LS) que o nbg.js e a sacola usam. */
const previa = window.__nbgPrevia || {}
// Como na loja: a página abre com os totais em 0, mesmo com peças na sacola
window.LS = { data: { cart: { subtotal: 0, discount: 0, total: 0, shipping: 0 } }, cart: {} }
if (!previa.semLsItens) LS.cart.items = previa.itens || []
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const naSacola = () => Boolean(document.querySelector('[data-nbg-carrinho]'))
const atualizar = (r) => {
  const itens = (r.items || []).map((i) => ({ id: i.variant_id, item_id: i.id, name: i.short_name, quantity: i.quantity }))
  const poe = (s, v) => document.querySelectorAll(s).forEach((e) => { e.textContent = v })
  poe('.js-cart-subtotal', reais(r.subtotal)); poe('.js-cart-discount', '-' + reais(r.desconto)); poe('.js-cart-total', reais(r.total))
  poe('.js-payment-discount-price-cart', reais(Math.round(r.total * 0.95)))
  document.querySelectorAll('.js-total-promotions').forEach((e) => { e.style.display = r.desconto ? '' : 'none' })
  r.items.forEach((i) => poe(`.js-cart-item-subtotal[data-line-item-id="${i.id}"]`, reais(i.subtotal)))
  // Como na loja: o evento chega antes dos totais, dos itens e do contador, que mudam logo depois
  document.dispatchEvent(new CustomEvent('cart.updated', { detail: { totals: {} } }))
  LS.data.cart = { ...LS.data.cart, subtotal: r.subtotal, discount: r.desconto, total: r.total }
  // Na página da sacola a lista da loja fica parada até recarregar
  if (!previa.semLsItens && !naSacola()) LS.cart.items = itens
  poe('.js-cart-widget-amount', r.items_count)
}
const mandar = (corpo) => fetch('/comprar/', { method: 'POST', headers: { 'x-ajax': '1' }, body: new URLSearchParams(corpo) }).then((r) => r.json())
LS.addToCartEnhanced = async (form, _a, _b, _c, _d, certo, erro) => {
  const r = await mandar(new FormData(form))
  if (!r.items) return erro()
  atualizar(r)
  certo()
}
document.addEventListener('click', async (e) => {
  const item = e.target.closest('.js-cart-item')
  if (item) {
    const campo = item.querySelector('.js-cart-quantity-input')
    const passo = e.target.closest('.js-cart-quantity-plus') ? 1 : e.target.closest('.js-cart-quantity-minus') ? -1 : 0
    const tirar = e.target.closest('.js-cart-item-remove')
    if (!passo && !tirar) return
    const novo = tirar ? 0 : Math.max(0, Number(campo.value) + passo)
    const r = await mandar({ mudar: item.dataset.itemId, quantidade: novo })
    // Como na loja: o campo também só muda depois do evento
    atualizar(r)
    if (novo > 0) campo.value = novo
    // A linha removida sai um pouco depois do evento
    if (novo === 0) { campo.value = 0; setTimeout(() => item.remove(), 80) }
  }
  if (e.target.closest('.js-calculate-shipping')) {
    const caixa = e.target.closest('[data-store="shipping-calculator"]')
    const [erro, espera, resposta] = ['.invalid-zipcode', '.js-shipping-calculator-spinner', '.js-shipping-calculator-response'].map((s) => caixa.querySelector(s))
    const certo = caixa.querySelector('.js-shipping-input').value.replace(/\D/g, '').length === 8
    erro.style.display = certo ? 'none' : ''
    resposta.style.display = 'none'
    if (!certo) return
    espera.style.display = ''
    // Mesmo pedido do ls.js, que mostra qualquer resposta na ordem em que chega
    const corpo = new URLSearchParams({ cep: caixa.querySelector('.js-shipping-input').value, originShippingCalculation: caixa.closest('#product-shipping-container') ? 'productDetail' : 'cart' })
    const variante = caixa.querySelector('#shipping-variant-id')
    if (variante) corpo.set('variant_id', variante.value)
    const r = await (await fetch('/frete/', { method: 'POST', body: corpo })).json()
    espera.style.display = 'none'
    resposta.style.display = ''
    resposta.innerHTML = r.html
  }
})
