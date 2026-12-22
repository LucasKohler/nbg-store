// Loja de mentira para a prévia: preços e regras do design v5, sem ligação com a loja real.
const TAM = ['P', 'M', 'G', 'GG', 'G1', 'G2', 'G3']
const ficha = [
  ['Oversized Scorpion', 'Mortal Kombat', 'recorte-scorpion', 'F5B800', 'Drop 01'],
  ['Oversized Terry Bogard', 'The King of Fighters', 'recorte-terry', 'E0281E', ''],
  ['Oversized Tanjiro', 'Demon Slayer', 'recorte-tanjiro', '08775A', 'New'],
  ['Oversized Akaza', 'Demon Slayer', 'recorte-akaza', 'F0528F', ''],
  ['Oversized Wolverine', 'X-Men', 'recorte-wolverine', 'FFD21F', 'New'],
  ['Oversized Sub-Zero', 'Mortal Kombat', 'recorte-subzero', '1766C2', 'Drop 01'],
  ['Oversized Iori Yagami', 'The King of Fighters', 'recorte-iori', '7A35D8', ''],
  ['Camiseta Oversized Shurato', 'Animes clássicos', 'foto-shurato', '', 'Drop 01'],
  ['Camiseta Oversized Gárgulas', 'Desenhos clássicos', 'foto-gargulas', '', 'New'],
  ['Camiseta Oversized Wolverine vs. Apocalipse', 'X-Men', 'foto-wxa', '', 'Pré-venda'],
  ['Camiseta Oversized Ciclope', 'X-Men', 'foto-ciclope', '', 'Colecionável'],
  ['Camiseta Oversized Yusuke', 'Yu Yu Hakusho', 'foto-yusuke', '', 'New']
]
const imagem = (arquivo, id, alt) => ({ id, alt, arquivo: `${arquivo}.webp` })

const criar = ([nome, serie, arquivo, cor, selo], n, extra = {}) => {
  const url = `/produtos/${nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '').replace(/[\u0300-\u036f]/g, '')}/`
  const preco = extra.preco ?? 12500
  const mais = extra.mais ?? (() => 0)
  const variations = extra.variations ?? [{ id: 1, name: 'Tamanho', options: TAM.map((t) => ({ id: t, name: t })) }]
  let combos = [[]]
  for (const v of variations) combos = combos.flatMap((c) => v.options.map((o) => [...c, o.name]))
  const imagens = [imagem(arquivo, n * 10 + 1, nome), imagem('foto-frente', n * 10 + 2, 'Frente'), imagem('foto-gola', n * 10 + 3, 'Gola canelada')]
  const variants_object = combos.map((c, i) => ({
    id: n * 1000 + i, option0: c[0] ?? null, option1: c[1] ?? null, option2: c[2] ?? null,
    price_number: (preco + mais(c)) / 100, price_number_raw: preco + mais(c), compare_at_price_number: extra.antes && !mais(c) ? extra.antes / 100 : null, compare_at_price_number_raw: extra.antes && !mais(c) ? extra.antes : null,
    available: extra.esgotado ? false : !(n === 2 && c[0] === 'P'), stock: 9, sku: `NBG-${n}${c.join('')}`, image: null
  }))
  return {
    id: 100 + n, name: nome, url, price: preco, compare_at_price: extra.antes ?? 0, display_price: !extra.semPreco, available: !extra.esgotado,
    category: { name: serie, url: '/camisetas/' }, sku: `NBG-OV-${String(n).padStart(2, '0')}`,
    tags: [cor && `cor-${cor}`, `serie-${serie}`, selo && `selo-${selo}`].filter(Boolean),
    images: imagens, other_images: imagens.slice(1), images_count: imagens.length, featured_image: imagens[0],
    variations, variants_object, selected_or_first_available_variant: variants_object[0],
    description: '<p>Arte exclusiva nas costas e frente limpa. Peça unissex.</p>'
  }
}

export const produtos = ficha.map((f, i) => criar(f, i + 1))
// Uma peça como as da loja real: tamanho, cor e local da estampa
produtos.push(criar(['Camiseta Oversized Ciclope Preta', 'X-Men', 'foto-ciclope', '', ''], 13, {
  antes: 14900,
  mais: (c) => (c[2] === 'Frente e costas' ? 2000 : 0),
  variations: [
    { id: 1, name: 'Tamanho', options: TAM.slice(0, 4).map((t) => ({ id: t, name: t })) },
    { id: 2, name: 'Cor', options: ['Preto', 'Off-white'].map((t) => ({ id: t, name: t })) },
    { id: 3, name: 'Local da estampa', options: ['Costas', 'Frente e costas'].map((t) => ({ id: t, name: t })) }
  ]
}))
export const kit = criar(['Kit Ultimate Geek', 'Kits', 'foto-kit', '', ''], 20, { preco: 53000 })
export const esgotado = criar(['Camiseta Oversized Gárgulas Azul', 'Desenhos clássicos', 'foto-gargulas', '', ''], 21, { esgotado: true })
export const semPreco = criar(['Oversized Scorpion Premium', 'Mortal Kombat', 'recorte-scorpion', 'F5B800', ''], 22, { semPreco: true })

const subs = ['Mortal Kombat', 'X-Men', 'Demon Slayer', 'Yu Yu Hakusho'].map((name) => ({ name, url: `/camisetas/${name.toLowerCase().replaceAll(' ', '-')}/` }))
export const categoria = { name: 'Camisetas Oversized', url: '/camisetas/', description: '', products_count: 0, subcategories: subs }
export const menus = {
  navigation: [
    { name: 'Lançamentos', url: '/lancamentos/' },
    { name: 'Camisetas', url: '/camisetas/', subitems: subs },
    { name: 'Universos', url: '/#universos' },
    { name: 'Combos', url: '/#combo' },
    { name: 'Sobre', url: '/contato/' }
  ],
  footer: [{ name: 'Tabela de medidas', url: '/contato/#medidas' }, { name: 'Envio e trocas', url: '/contato/#envios' }]
}
export const loja = {
  name: 'NBG Store', url: '/', domain: 'nbgstore.com.br', cart_url: '/comprar/', products_url: '/camisetas/', search_url: '/busca/', contact_url: '/contato/',
  customer_login_url: '/account/login/', customer_register_url: '/account/register/', customer_home_url: '/account/', customer_reset_password_url: '/account/reset/',
  instagram: 'https://instagram.com/', whatsapp: 'https://wa.me/', has_shipping: true, shipping_calculator_url: '/frete/'
}
export const filtros = [
  { key: 'variation_1', name: 'Tamanho', type: 'variant', has_products: true, values: TAM.map((name) => ({ name, product_count: 9, selected: false })) },
  { key: 'variation_2', name: 'Cor', type: 'variant', has_products: true, values: [{ name: 'Preto', product_count: 7, selected: false }, { name: 'Off-white', product_count: 5, selected: false }] },
  { key: 'price', name: 'Preço', type: 'price', has_products: true, values: [] }
]
