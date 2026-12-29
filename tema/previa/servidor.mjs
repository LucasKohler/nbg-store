// npm run previa  →  http://localhost:4173 . Loja de mentira: não fala com a Nuvemshop.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname, normalize, sep, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pagina, dados, somar, CAMADA } from './render.mjs'

const aqui = dirname(fileURLToPath(import.meta.url))
const tipos = { '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png' }
const tudo = [...dados.produtos, ...dados.destaques, dados.kit, dados.esgotado, dados.semPreco]
let itens = []
let proximoItem = 1
const sacolas = []

const SIM = ['cupom', 'lembrete', 'cliente', 'email', 'telefone', 'zap', 'servico', 'sem-itens-ls']
const opcoesPrevia = (url, req) => {
  const q = url.searchParams
  const cookies = {}
  for (const parte of (req.headers.cookie || '').split(';')) {
    const i = parte.indexOf('=')
    if (i < 0) continue
    const nome = parte.slice(0, i).trim()
    if (nome === 'nbg-sim') try { Object.assign(cookies, JSON.parse(decodeURIComponent(parte.slice(i + 1).trim()))) } catch {}
  }
  const sim = { ...cookies }
  for (const k of SIM) if (q.has(k)) sim[k] = q.get(k)
  const cookie = SIM.some((k) => q.has(k)) ? `nbg-sim=${encodeURIComponent(JSON.stringify(sim))}; Path=/; SameSite=Lax` : ''
  const settings = { nbg_servico_whatsapp: `http://${req.headers.host || 'localhost'}` }
  const ligado = (v) => v !== '0' && v !== 'false'
  if ('cupom' in sim) settings.nbg_janela_cupom = ligado(sim.cupom)
  if ('lembrete' in sim) settings.nbg_lembrete_sacola = ligado(sim.lembrete)
  const servico = sim.servico
  if (servico === 'fora') settings.nbg_servico_whatsapp = 'https://nbg-servico-fora.invalid'
  else if (servico != null && servico !== 'previa') settings.nbg_servico_whatsapp = servico
  const op = { settings }
  if ('cliente' in sim) op.customer = sim.cliente === '0' ? null : { email: sim.email || 'cliente@exemplo.com', phone: sim.telefone || '55 11 99999-9999' }
  if ('zap' in sim) op.loja = { whatsapp: sim.zap }
  if (sim['sem-itens-ls'] === '1') op.semLsItens = true
  return { op, cookie }
}

const mudar = (f) => {
  if (f.has('mudar')) {
    const n = Number(f.get('quantidade'))
    itens = itens.map((i) => (String(i.linha ?? i.variante.id) === f.get('mudar') ? { ...i, quantidade: n } : i)).filter((i) => i.quantidade > 0)
    return true
  }
  const produto = tudo.find((p) => String(p.id) === f.get('add_to_cart'))
  const variante = produto?.variants_object.find((v) => [0, 1, 2].every((n) => (f.get(`variation[${n}]`) ?? null) === v[`option${n}`]))
  if (!variante?.available) return false
  const ja = itens.find((i) => i.variante.id === variante.id)
  if (ja) ja.quantidade += Number(f.get('quantity') || 1)
  else itens.push({ produto, variante, quantidade: Number(f.get('quantity') || 1), linha: proximoItem++ })
  return true
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x')
    const caminho = decodeURIComponent(url.pathname)
    const { op: previa, cookie } = opcoesPrevia(url, req)
    if (cookie) res.setHeader('set-cookie', cookie)
    const html = (nome, op, codigo = 200) => { res.writeHead(codigo, { 'content-type': 'text/html; charset=utf-8' }); res.end(pagina(nome, { itens, ...previa, ...op })) }
    if (caminho === '/loja-falsa.js' || caminho.startsWith('/static/')) {
      const raiz = caminho === '/loja-falsa.js' ? aqui : join(CAMADA, 'static')
      const arquivo = normalize(join(raiz, caminho.replace(/^\/static/, '')))
      if (!arquivo.startsWith(normalize(raiz) + sep)) throw new Error('fora da pasta')
      const corpo = await readFile(arquivo)
      res.writeHead(200, { 'content-type': tipos[extname(arquivo)] || 'application/octet-stream', 'cache-control': 'no-store' })
      return res.end(corpo)
    }
    if (caminho === '/comprar/' && req.method === 'POST') {
      let corpo = ''
      for await (const parte of req) corpo += parte
      const certo = mudar(new URLSearchParams(corpo))
      if (!req.headers['x-ajax']) { res.writeHead(303, { location: '/comprar/' }); return res.end() }
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(certo ? somar(itens) : { erro: true }))
    }
    if (caminho === '/sacola' && req.method === 'POST') {
      let corpo = ''
      for await (const parte of req) corpo += parte
      let json = null
      try { json = JSON.parse(corpo) } catch {}
      sacolas.push(json ?? corpo)
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      return res.end('{"ok":true}')
    }
    if (caminho === '/sacola' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(JSON.stringify(sacolas))
    }
    if (caminho === '/sacola' && req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type' })
      return res.end()
    }
    if (caminho === '/frete/') {
      await new Promise((ok) => setTimeout(ok, 900))
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ success: true, html: '<div class="n-ship-line"><span>Exemplo da prévia · PAC</span><span>R$ 19,90</span></div>' }))
    }
    if (caminho === '/') return html('home', { casar: !url.searchParams.has('sem-produtos') })
    if (caminho === '/comprar/') return html('cart')
    if (caminho === '/contato/') return html('contact')
    if (caminho === '/busca/') {
      const q = url.searchParams.get('q') || ''
      const achados = tudo.filter((p) => `${p.name} ${p.category.name}`.toLowerCase().includes(q.toLowerCase()))
      return html('search', { query: q, products: achados, pages: { amount: 1 } })
    }
    if (caminho === '/camisetas/' || caminho === '/lancamentos/') return html('category')
    if (caminho === '/privacidade/') return html('page', { page: { name: 'Política de privacidade', url: caminho, content: '<h2>Texto do painel</h2><p>O conteúdo desta página vem do painel da Nuvemshop.</p>' } })
    if (caminho === '/account/login/') return html('account/login')
    if (caminho === '/account/register/') return html('account/register')
    const product = tudo.find((p) => p.url === caminho)
    if (product) return html('product', { product })
    return html('404', {}, 404)
  } catch (erro) {
    res.writeHead(erro.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(String(erro.stack || erro))
  }
})
const porta = Number(process.env.PORT ?? 4173)
servidor.listen(porta, '127.0.0.1', () => console.log(`Prévia em http://localhost:${servidor.address().port}`))
