/* Imita, só na prévia, as funções da Nuvemshop (LS) que o nbg.js e a sacola usam. */
const previa = window.__nbgPrevia || {}
window.LS = { data: { cart: previa.semLsItens ? {} : { items: previa.itens || [] } } }
const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const atualizar = (r) => {
  const itens = (r.items || []).map((i) => ({ id: i.id, name: i.short_name, quantity: i.quantity }))
  LS.data.cart = { subtotal: r.subtotal, discount: r.desconto, total: r.total }
  if (!previa.semLsItens) LS.data.cart.items = itens
  document.querySelectorAll('.js-cart-widget-amount').forEach((e) => { e.textContent = r.items_count })
  const poe = (s, v) => document.querySelectorAll(s).forEach((e) => { e.textContent = v })
  poe('.js-cart-subtotal', reais(r.subtotal)); poe('.js-cart-discount', '-' + reais(r.desconto)); poe('.js-cart-total', reais(r.total))
  poe('.js-payment-discount-price-cart', reais(Math.round(r.total * 0.95)))
  document.querySelectorAll('.js-total-promotions').forEach((e) => { e.style.display = r.desconto ? '' : 'none' })
  r.items.forEach((i) => poe(`.js-cart-item-subtotal[data-line-item-id="${i.id}"]`, reais(i.subtotal)))
  document.dispatchEvent(new CustomEvent('cart.updated', { detail: { totals: {} } }))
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
    campo.value = tirar ? 0 : Math.max(0, Number(campo.value) + passo)
    const r = await mandar({ mudar: item.dataset.itemId, quantidade: campo.value })
    if (campo.value === '0') item.remove()
    atualizar(r)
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
