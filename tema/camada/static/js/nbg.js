/* NBG Store · comportamento do design v5.
   A compra passa pelo LS.addToCartEnhanced da Nuvemshop; aqui só escolhemos a variação e animamos.
   Sem este arquivo a loja continua funcionando: os botões viram links para a peça. */
(() => {
  'use strict'
  const um = (s, raiz = document) => raiz.querySelector(s)
  const todos = (s, raiz = document) => [...raiz.querySelectorAll(s)]
  const topo = um('[data-nbg-topo]')
  // Regras do painel da Nuvemshop, lidas pelo snippets/nbg/regra.tpl. Zero: a regra não está ativa.
  const PIX = Number(topo?.dataset.pix || 0)
  let FRETE = Number(topo?.dataset.frete || 0)
  const COMBO = (topo?.dataset.combo || '').split(',').filter(Boolean).map((f) => f.split(':').map(Number)).sort((a, b) => a[0] - b[0])
  const SACOLA = topo?.dataset.sacolaUrl || '/comprar/'
  const parado = matchMedia('(prefers-reduced-motion: reduce)')
  const celular = matchMedia('(max-width: 899.98px)')
  const real = (centavos) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ')
  const animar = (el, quadros, opcoes) => (el && !parado.matches && el.animate ? el.animate(quadros, opcoes) : null)
  const SAI = 'cubic-bezier(.16,1,.3,1)'
  const SOCO = 'cubic-bezier(.34,1.56,.64,1)'
  const criar = (tag, classe, texto) => {
    const el = document.createElement(tag)
    if (classe) el.className = classe
    if (texto != null) el.textContent = texto
    return el
  }
  // Área solta no fim da página para o que fica por cima de tudo
  const solto = criar('div', 'nbg n-in')
  solto.style.background = 'none'
  document.body.append(solto)

  /* ---------- topo e menu ---------- */
  const avisos = um('[data-nbg-avisos]')
  const medirTopo = () => avisos && document.documentElement.style.setProperty('--n-topo', `${avisos.offsetHeight}px`)
  medirTopo()
  addEventListener('resize', medirTopo, { passive: true })
  todos('.n-gaveta nav > *').forEach((el, i) => el.style.setProperty('--d', i))
  document.addEventListener('click', (e) => {
    const abre = e.target.closest('[data-nbg-abre]')
    if (abre) document.getElementById(abre.dataset.nbgAbre)?.showModal()
    if (e.target.closest('[data-nbg-fecha]') || e.target.tagName === 'DIALOG') e.target.closest('dialog')?.close()
    if (e.target.closest('[data-nbg-filtros]')) {
      const painel = um('#n-filtros')
      const aberto = painel.classList.toggle('n-aberto')
      document.body.style.overflow = aberto ? 'hidden' : ''
      todos('[data-nbg-filtros][aria-expanded]').forEach((b) => b.setAttribute('aria-expanded', aberto))
      um(aberto ? '#n-filtros [data-nbg-filtros]' : '.n-m-bar [data-nbg-filtros]')?.focus()
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && um('#n-filtros.n-aberto')) um('#n-filtros [data-nbg-filtros]').click()
  })

  /* ---------- aparecer ao rolar ---------- */
  todos('.n-hero-copy > *').forEach((el, i) => el.style.setProperty('--d', i))
  const revelar = todos('[data-rev]')
  if (!parado.matches && 'IntersectionObserver' in window) {
    const mostrar = (el) => {
      el.classList.remove('n-espera')
      const espera = Number(el.style.getPropertyValue('--d') || 0) * 80 + 1000
      setTimeout(() => el.classList.add('n-pronto'), espera)
    }
    const olho = new IntersectionObserver((entradas) => {
      for (const { isIntersecting, target } of entradas) {
        if (!isIntersecting) continue
        olho.unobserve(target)
        const alvos = target.nReveal || [target]
        alvos.forEach(mostrar)
      }
    }, { rootMargin: '0px 0px -8% 0px' })
    for (const el of revelar) {
      const irmaos = [...el.parentElement.children].filter((x) => x.dataset.rev === el.dataset.rev)
      el.style.setProperty('--d', irmaos.indexOf(el) % 4)
      if (el.getBoundingClientRect().top < innerHeight * 0.92) { el.classList.add('n-pronto'); continue }
      el.classList.add('n-espera')
      // Fatias e títulos ficam recortados fora do lugar; quem é observado é um vizinho que não se mexe
      if (el.dataset.rev === 'fatia') {
        const pai = el.parentElement
        pai.nReveal ||= []
        pai.nReveal.push(el)
        olho.observe(pai)
      } else if (el.dataset.rev === 'titulo') {
        const guarda = criar('span')
        guarda.style.cssText = 'position:absolute;width:1px;height:1px;pointer-events:none'
        guarda.setAttribute('aria-hidden', 'true')
        el.before(guarda)
        guarda.nReveal = [el]
        olho.observe(guarda)
      } else olho.observe(el)
    }
    addEventListener('beforeprint', () => revelar.forEach(mostrar))
  }

  /* ---------- números que sobem ---------- */
  const contar = (el, de, para, formato = Math.round, ms = 600) => {
    if (parado.matches || de === para) { el.textContent = formato(para); return }
    const inicio = performance.now()
    el.nConta = inicio
    const passo = (agora) => {
      if (el.nConta !== inicio) return
      const t = Math.min(1, (agora - inicio) / ms)
      el.textContent = formato(de + (para - de) * (1 - (1 - t) ** 4))
      if (t < 1) requestAnimationFrame(passo)
    }
    requestAnimationFrame(passo)
  }
  todos('[data-conta]').forEach((el) => {
    new IntersectionObserver(([e], o) => {
      if (!e.isIntersecting) return
      o.disconnect()
      contar(el, Number(el.dataset.conta) - 40, Number(el.dataset.conta), Math.round, 1100)
    }).observe(el)
  })

  /* ---------- produto: variações ---------- */
  const ler = (caixa) => {
    try {
      return { id: caixa.dataset.produto, nome: caixa.dataset.nome, url: caixa.dataset.url, variacoes: JSON.parse(caixa.dataset.variacoes || '[]'), semPreco: 'semPreco' in caixa.dataset, variantes: Object.values(JSON.parse(caixa.dataset.variantes || '[]')) }
    } catch { return null }
  }
  const centavos = (v) => Number(v.price_number_raw ?? Math.round(v.price_number * 100))
  // Escolhas da caixa, por posição da variação; o que tem uma opção só já vem resolvido
  const escolhas = (caixa, produto) => {
    caixa.nEscolhas ||= {}
    produto.variacoes.forEach((v, i) => { if (v.opcoes.length === 1) caixa.nEscolhas[i] = v.opcoes[0] })
    return caixa.nEscolhas
  }
  const combina = (variante, escolha, menos) => Object.entries(escolha).every(([i, valor]) => Number(i) === menos || variante[`option${i}`] === valor)
  const faltam = (caixa, produto) => {
    const escolha = escolhas(caixa, produto)
    return produto.variacoes.map((v, i) => i).filter((i) => escolha[i] == null)
  }
  const achar = (caixa, produto) => produto.variantes.find((v) => combina(v, escolhas(caixa, produto)))
  const pintarEscolha = (caixa, produto) => {
    const escolha = escolhas(caixa, produto)
    for (const b of todos('[data-opcao]', caixa)) {
      const i = Number(b.dataset.v)
      const ligado = escolha[i] === b.dataset.opcao
      b.setAttribute('aria-pressed', ligado)
      b.disabled = !ligado && !produto.variantes.some((v) => v.available && v[`option${i}`] === b.dataset.opcao && combina(v, escolha, i))
    }
    for (const g of todos('[data-variacao]', caixa)) um('[data-escolhido]', g).textContent = escolha[g.dataset.variacao] ?? 'escolha'
    const botao = um('[data-pede-tamanho][data-nbg-add]', caixa)
    if (botao && !botao.nOcupado) botao.textContent = faltam(caixa, produto).length === produto.variacoes.filter((v) => v.opcoes.length > 1).length && faltam(caixa, produto).length ? `Escolher tamanho${caixa.hasAttribute('data-hero-compra') ? ' →' : ''}` : 'Adicionar à sacola'
  }
  const pintarPreco = (caixa, valor) => {
    const pct = Number(caixa.dataset.pixPct ?? PIX)
    const poe = (sel, novo) => todos(sel, caixa).forEach((el) => {
      const antes = Number(el.textContent.replace(/\D/g, '')) || novo
      contar(el, antes, novo, (n) => real(Math.round(n)), 450)
    })
    poe('[data-preco]', valor)
    poe('[data-pix]', Math.round(valor * (100 - pct) / 100))
    todos('[data-linha-pix]', caixa).forEach((el) => { el.hidden = !pct })
    todos('[data-pix-pct-label]', caixa).forEach((el) => { el.textContent = pct })
    const vezes = Number(caixa.dataset.parcelas || 0)
    todos('[data-vezes]', caixa).forEach((el) => { el.textContent = vezes })
    if (vezes) poe('[data-parcela]', Math.round(valor / vezes))
    todos('[data-combo-peca]', caixa).forEach((el) => poe('[data-combo-peca]', Math.round(valor * (100 - el.dataset.comboPeca) / 100)))
  }

  const pintarVariante = (caixa, produto) => {
    const variante = achar(caixa, produto)
    if (!variante || produto.semPreco) return
    pintarPreco(caixa, centavos(variante))
    const antes = um('[data-preco-antes]', caixa)
    if (!antes) return
    const cheio = Number(variante.compare_at_price_number_raw ?? Math.round((variante.compare_at_price_number || 0) * 100))
    antes.hidden = !(cheio > centavos(variante))
    if (!antes.hidden) antes.textContent = real(cheio)
  }

  /* ---------- pôr na sacola ---------- */
  const alvoSacola = um('[data-nbg-sacola]')
  const contador = um('[data-nbg-contador]')
  const pulsar = () => {
    if (!contador) return
    contador.classList.remove('n-pulsa')
    void contador.offsetWidth
    contador.classList.add('n-pulsa')
  }
  const voar = (img) => {
    if (!img || !alvoSacola || parado.matches) return Promise.resolve()
    const a = img.getBoundingClientRect()
    const b = alvoSacola.getBoundingClientRect()
    const lado = Math.min(a.width, a.height, 300)
    const x0 = Math.min(Math.max(a.left + a.width / 2, lado / 2), innerWidth - lado / 2) - lado / 2
    const y0 = Math.min(Math.max(a.top + a.height / 2, lado / 2), innerHeight - lado / 2) - lado / 2
    const copia = criar('img', 'n-voa')
    copia.src = img.currentSrc || img.src
    copia.alt = ''
    copia.style.cssText = `left:${x0}px;top:${y0}px;width:${lado}px;height:${lado}px`
    solto.append(copia)
    const dx = b.left + b.width / 2 - (x0 + lado / 2)
    const dy = b.top + b.height / 2 - (y0 + lado / 2)
    const fim = copia.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.35}px,${Math.min(dy, 0) * 0.6 - 60}px) rotate(-14deg) scale(.75)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${dx}px,${dy}px) rotate(200deg) scale(.06)`, opacity: 0.7 }
    ], { duration: 780, easing: 'cubic-bezier(.5,0,.3,1)' }).finished
    return fim.catch(() => {}).then(() => copia.remove())
  }
  let toast
  const avisar = (texto, comLink) => {
    if (!toast) {
      toast = criar('div', 'n-toast')
      toast.setAttribute('role', 'status')
      solto.append(toast)
      void toast.offsetWidth
    }
    toast.replaceChildren(criar('span', '', texto))
    if (comLink) {
      const link = criar('a', '', 'Ver sacola →')
      link.href = SACOLA
      toast.append(link)
    }
    requestAnimationFrame(() => toast.classList.add('n-vem'))
    clearTimeout(toast.nTempo)
    toast.nTempo = setTimeout(() => toast.classList.remove('n-vem'), 5000)
  }
  const tremer = (el) => {
    if (!el) return
    el.classList.remove('n-treme')
    void el.offsetWidth
    el.classList.add('n-treme')
  }

  /* ---------- janelinha de cupom e lembrete da sacola ---------- */
  const CHAVE_TESTE = 'nbg-teste'
  const CHAVE_VISTA = 'nbg-janela-cupom'
  const CHAVE_CODIGO = 'nbg-sacola-codigo'
  const CHAVE_CODIGO_CLIENTE = 'nbg-sacola-codigo-cliente'
  const guardar = (chave, valor) => { try { localStorage.setItem(chave, valor) } catch {} }
  const lerGuardado = (chave) => { try { return localStorage.getItem(chave) } catch { return null } }
  const apagarGuardado = (chave) => { try { localStorage.removeItem(chave) } catch {} }
  const parametros = new URLSearchParams(location.search)
  if (parametros.has('nbg-teste-cupom')) {
    if (parametros.get('nbg-teste-cupom') === '1') guardar(CHAVE_TESTE, '1')
    else if (parametros.get('nbg-teste-cupom') === '0') apagarGuardado(CHAVE_TESTE)
  }
  const modoTeste = lerGuardado(CHAVE_TESTE) === '1'
  const janelaLigada = topo?.dataset.janela === '1' || modoTeste
  const lembreteLigado = topo?.dataset.lembrete === '1'
  const previa = document.body.hasAttribute('data-nbg-previa')
  const servicoBruto = (topo?.dataset.servico || '').replace(/\/+$/, '')
  const servico = servicoBruto && (servicoBruto.startsWith('https://') || (previa && (servicoBruto === location.origin || servicoBruto.startsWith(`${location.origin}/`)))) ? servicoBruto : ''
  const numeroZap = (valor) => {
    const texto = String(valor || '').trim()
    if (!texto) return ''
    let bruto = ''
    if (/^(?:https?:\/\/)?(?:www\.)?wa\.me\//i.test(texto)) bruto = texto.replace(/^(?:https?:\/\/)?(?:www\.)?wa\.me\//i, '').split(/[/?#]/)[0]
    else if (/api\.whatsapp\.com\/send/i.test(texto)) {
      try { bruto = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`).searchParams.get('phone') || '' } catch { return '' }
    } else if (/^\+?[\d\s().-]+$/.test(texto)) bruto = texto
    else return ''
    const digitos = bruto.replace(/\D/g, '')
    return /^\d{8,15}$/.test(digitos) ? digitos : ''
  }
  const numero = numeroZap(topo?.dataset.zap || '')
  const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const sortearCodigo = () => {
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    let codigo = ''
    for (const b of bytes) codigo += ALFABETO[b & 31]
    return codigo
  }
  const lerCodigo = (chave, criar = true) => {
    let salvo = null
    try { salvo = JSON.parse(lerGuardado(chave) || 'null') } catch {}
    if (salvo && /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(salvo.codigo || '') && Number.isFinite(Number(salvo.data)) && Date.now() - Number(salvo.data) < 24 * 60 * 60 * 1000) return salvo
    if (!criar) return null
    const novo = { codigo: sortearCodigo(), data: Date.now() }
    guardar(chave, JSON.stringify(novo))
    return novo
  }
  const itensSacola = () => {
    const itens = []
    const naSacola = um('[data-nbg-carrinho]')
    if (naSacola) {
      // Na página da sacola a lista da loja fica parada: valem as linhas e os campos
      for (const linha of todos('.n-citem', naSacola)) {
        const nome = um('.n-citem-nome', linha)?.textContent.trim()
        const quantidade = Number(um('.js-cart-quantity-input', linha)?.value) || 0
        if (nome && quantidade > 0) itens.push({ nome, quantidade })
      }
      return itens
    }
    const lista = window.LS?.cart?.items
    if (!Array.isArray(lista)) return itens
    for (const item of lista) {
      if (!item) continue
      const nome = String(item.name || '').trim()
      const quantidade = Number(item.quantity) || 0
      if (nome && quantidade > 0) itens.push({ nome, quantidade })
    }
    return itens
  }
  const quantidadeSacola = () => {
    const itens = itensSacola()
    if (itens.length || Array.isArray(window.LS?.cart?.items)) return itens.reduce((n, i) => n + i.quantidade, 0)
    return Number((contador?.textContent || '').replace(/\D/g, '')) || 0
  }
  // A loja abre a página com subtotal 0 e só o acerta logo depois do primeiro cart.updated
  let subtotalVale = false
  document.addEventListener('cart.updated', () => setTimeout(() => { subtotalVale = true }, 0))
  const sacolaVazia = () => {
    if (!um('[data-nbg-carrinho]')) return false
    if (itensSacola().length === 0) return true
    return subtotalVale && Number(window.LS?.data?.cart?.subtotal) === 0
  }
  let cliente = null
  let clienteBuscado = false
  let clienteEmCurso = null
  let clienteRevalidar = false
  const lerAtributosCliente = (el) => {
    if (!el) return null
    const email = (el.dataset.clienteEmail || '').trim()
    const telefone = (el.dataset.clienteTelefone || '').trim()
    delete el.dataset.clienteEmail
    delete el.dataset.clienteTelefone
    return email && telefone ? { email, telefone } : null
  }
  // Lê e tira do DOM logo ao abrir, mesmo que nada vá ser enviado
  cliente = lerAtributosCliente(topo)
  const carregarCliente = () => {
    if (!lembreteLigado) return Promise.resolve(null)
    if (cliente) return Promise.resolve(cliente)
    if (clienteEmCurso) return clienteEmCurso
    if (clienteBuscado) return Promise.resolve(null)
    if (um('[data-nbg-carrinho]') && !clienteRevalidar) {
      clienteBuscado = true
      return Promise.resolve(null)
    }
    clienteBuscado = true
    clienteEmCurso = window.fetch(SACOLA, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((html) => {
        if (!html) return null
        const dados = lerAtributosCliente(um('[data-nbg-topo]', new DOMParser().parseFromString(html, 'text/html')))
        cliente = dados
        return dados
      })
      .catch(() => null)
      .finally(() => { clienteEmCurso = null })
    return clienteEmCurso
  }
  const enviarSacola = (corpo) => {
    if (!servico) return
    window.fetch(`${servico}/sacola`, {
      method: 'POST',
      keepalive: true,
      mode: 'cors',
      credentials: 'omit',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(corpo)
    }).catch(() => {})
  }
  const cupomPedido = () => Boolean(lerCodigo(CHAVE_CODIGO, false)?.pedido)
  const enviarJanelinha = (agora, registroDado) => {
    const registro = registroDado || lerCodigo(CHAVE_CODIGO, Boolean(agora))
    if (!registro) return
    if (!registro.pedido) {
      if (!agora) return
      registro.pedido = true
      guardar(CHAVE_CODIGO, JSON.stringify(registro))
    }
    enviarSacola({ codigo: registro.codigo, origem: 'janelinha', itens: sacolaVazia() ? [] : itensSacola() })
    if (!agora || !lembreteLigado || !lerCodigo(CHAVE_CODIGO_CLIENTE, false)) return
    const zerarCadastro = (dados) => {
      if (!dados) return
      const cadastro = lerCodigo(CHAVE_CODIGO_CLIENTE, false)
      if (cadastro) enviarSacola({ codigo: cadastro.codigo, origem: 'cadastro', itens: [], email: dados.email, telefone: dados.telefone })
    }
    if (cliente) zerarCadastro(cliente)
    else carregarCliente().then(zerarCadastro)
  }
  const enviarCliente = (dados, criar = true) => {
    if (!dados) return
    const registro = lerCodigo(CHAVE_CODIGO_CLIENTE, criar)
    if (!registro) return
    enviarSacola({ codigo: registro.codigo, origem: 'cadastro', itens: sacolaVazia() ? [] : itensSacola(), email: dados.email, telefone: dados.telefone })
  }
  let timerSacola = 0
  let envioPendente = false
  const enviarMudanca = (somenteExistentes = false) => {
    envioPendente = false
    clearTimeout(timerSacola)
    timerSacola = 0
    if (cupomPedido()) {
      if (janelaLigada) enviarJanelinha(false)
      return
    }
    if (!lembreteLigado) return
    if (somenteExistentes && !lerCodigo(CHAVE_CODIGO_CLIENTE, false)) return
    const criar = !somenteExistentes
    if (cliente) { enviarCliente(cliente, criar); return }
    carregarCliente().then((dados) => { if (dados && !cupomPedido()) enviarCliente(dados, criar) })
  }
  const agendarMudanca = (somenteExistentes = false) => {
    if (cupomPedido()) {
      if (!janelaLigada) return
    } else if (!lembreteLigado) return
    clearTimeout(timerSacola)
    // Na página da sacola, esvaziar recarrega a página: o envio sai antes disso
    const vazia = sacolaVazia()
    envioPendente = true
    if (lembreteLigado && !cliente && !clienteBuscado) carregarCliente()
    timerSacola = setTimeout(() => enviarMudanca(somenteExistentes), vazia ? 0 : 2000)
  }
  addEventListener('pagehide', () => { if (envioPendente) enviarMudanca() })
  let janelaVistaNaPagina = false
  const janelaVista = () => {
    if (janelaVistaNaPagina) return true
    const salvo = Number(lerGuardado(CHAVE_VISTA) || 0)
    return Number.isFinite(salvo) && salvo > 0 && Date.now() - salvo < 30 * 24 * 60 * 60 * 1000
  }
  const marcarJanelaVista = () => {
    janelaVistaNaPagina = true
    guardar(CHAVE_VISTA, String(Date.now()))
  }
  let animacaoAdicao = null
  let adicionando = 0
  let adicoesJuntas = false
  let timerAdicao = 0
  let janelaPendente = false
  let janelaCupom = null
  let focoAntes = null
  let botaoAdicao = null
  let janelaAntes = -1
  let janelaQtd = 0
  let timerJanela = 0
  const dialogoAberto = () => Boolean(um('dialog[open]'))
  const abrirJanela = () => {
    if (janelaVista() || dialogoAberto() || quantidadeSacola() !== 1) return
    const registro = lerCodigo(CHAVE_CODIGO, true)
    const texto = encodeURIComponent(`Oi! Quero meu cupom da NBG Store. Sacola: ${registro.codigo}`)
    janelaCupom?.remove()
    focoAntes = botaoAdicao?.isConnected ? botaoAdicao : document.activeElement
    const janela = criar('dialog', 'n-cupom-janela')
    janela.setAttribute('aria-labelledby', 'n-cupom-titulo')
    const cabeca = criar('div', 'n-cupom-topo')
    cabeca.append(criar('span', 'n-tag n-cyan n-micro', 'Peça na sacola'))
    const fechar = criar('button', 'n-cupom-x', '×')
    fechar.type = 'button'
    fechar.dataset.nbgFecha = ''
    fechar.setAttribute('aria-label', 'Fechar')
    cabeca.append(fechar)
    const titulo = criar('h2', 'n-display', '5% OFF nessa peça')
    titulo.id = 'n-cupom-titulo'
    const chamada = criar('p', 'n-cupom-texto', PIX > 0 ? `Receba o cupom no seu WhatsApp. Ele ainda soma com os ${PIX}% do Pix.` : 'Receba o cupom no seu WhatsApp.')
    const link = criar('a', 'n-btn n-btn-buy n-pixel-step', 'Receber cupom no WhatsApp')
    link.href = `https://wa.me/${numero}?text=${texto}`
    link.target = '_blank'
    link.rel = 'noopener'
    link.addEventListener('click', () => {
      enviarJanelinha(true, registro)
      janela.close()
    })
    const nao = criar('button', 'n-cupom-nao', 'Agora não')
    nao.type = 'button'
    nao.dataset.nbgFecha = ''
    const miudo = criar('p', 'n-cupom-miudo', 'Ao pedir o cupom, você aceita receber ofertas e lembretes da NBG Store pelo WhatsApp. Válido para 1 peça, 1 uso por cliente, desconto de até R$ 6,25.')
    janela.append(cabeca, titulo, chamada, link, nao, miudo)
    janela.addEventListener('click', (e) => {
      if (e.target !== janela) return
      const r = janela.getBoundingClientRect()
      const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      e.stopPropagation()
      if (!dentro) janela.close()
    })
    janela.addEventListener('close', () => {
      if (focoAntes && focoAntes.isConnected) focoAntes.focus({ preventScroll: true })
      focoAntes = null
    })
    solto.append(janela)
    janelaCupom = janela
    janela.showModal()
    marcarJanelaVista()
  }
  const tentarJanela = (desde = Date.now()) => {
    clearTimeout(timerJanela)
    timerJanela = 0
    if (!janelaLigada || !numero || um('[data-nbg-carrinho]')) return
    if (janelaVista() || dialogoAberto()) return
    if (adicionando > 0 || animacaoAdicao) { janelaPendente = true; return }
    if (janelaAntes !== 0 || janelaQtd !== 1) return
    const quantidade = quantidadeSacola()
    if (quantidade === 1) { abrirJanela(); return }
    if (quantidade > 1) return
    // A lista e o contador podem chegar depois do evento de adicionar
    const resta = 2000 - (Date.now() - desde)
    if (resta > 0) timerJanela = setTimeout(() => tentarJanela(desde), Math.min(400, resta))
  }
  document.addEventListener('cart.updated', () => {
    agendarMudanca()
    if (!janelaLigada || !numero || um('[data-nbg-carrinho]')) return
    if (adicionando > 0) {
      janelaPendente = true
      clearTimeout(timerAdicao)
      timerAdicao = setTimeout(() => {
        timerAdicao = 0
        if (adicionando > 0 && !animacaoAdicao) { adicionando = 0; tentarJanela() }
      }, 1000)
      return
    }
    setTimeout(tentarJanela, 0)
  })

  const comprar = (caixa, produto, botao, { quantidade = 1, img } = {}) => {
    if (botao.nOcupado) return
    const antes = quantidadeSacola()
    botaoAdicao = botao
    const escolha = escolhas(caixa, produto)
    const form = criar('form')
    form.method = 'post'
    form.action = SACOLA
    form.hidden = true
    const campo = (nome, valor) => {
      const c = criar('input')
      c.type = 'hidden'
      c.name = nome
      c.value = valor
      form.append(c)
    }
    campo('add_to_cart', produto.id)
    produto.variacoes.forEach((_, i) => campo(`variation[${i}]`, escolha[i]))
    campo('quantity', quantidade)
    const enviar = criar('input', 'js-addtocart')
    enviar.type = 'submit'
    form.append(enviar)
    solto.append(form)
    if (typeof window.LS?.addToCartEnhanced !== 'function') { form.submit(); return }

    adicoesJuntas = adicionando > 0
    adicionando++
    janelaPendente = false
    janelaAntes = -1
    janelaQtd = 0
    const rotulo = botao.innerHTML
    botao.nOcupado = true
    botao.setAttribute('aria-busy', 'true')
    botao.textContent = 'Adicionando…'
    let acabou = false
    const terminar = (certo) => {
      if (acabou) return
      acabou = true
      adicionando = Math.max(0, adicionando - 1)
      clearTimeout(limite)
      clearTimeout(timerAdicao)
      timerAdicao = 0
      botao.removeAttribute('aria-busy')
      const recado = um('.alert', form)?.textContent.trim()
      setTimeout(() => form.remove(), 0)
      const voltar = () => { botao.nOcupado = false; botao.classList.remove('n-feito'); botao.innerHTML = rotulo }
      if (!certo) {
        janelaPendente = false
        if (botaoAdicao === botao) botaoAdicao = null
        voltar()
        tremer(botao)
        avisar(recado || 'Não deu para adicionar. Essa variação pode ter esgotado.')
        return
      }
      botao.classList.add('n-feito')
      botao.textContent = 'Adicionado ✓'
      setTimeout(voltar, 1900)
      janelaAntes = adicoesJuntas ? -1 : antes
      janelaQtd = quantidade
      if (um('[data-nbg-carrinho]')) { location.reload(); return }
      agendarMudanca()
      const animacao = voar(img).then(pulsar)
      animacaoAdicao = animacao
      animacao.finally(() => {
        if (animacaoAdicao === animacao) animacaoAdicao = null
        tentarJanela()
      })
      avisar(`${produto.nome} na sacola`, true)
    }
    const limite = setTimeout(() => terminar(false), 15000)
    // Só a resposta deste pedido conta: cart.updated também dispara pelos pedidos de outros botões
    window.LS.addToCartEnhanced(form, 'Adicionado', 'Adicionando', 'Sem estoque', true, () => terminar(true), () => terminar(false))
  }

  /* folha com todas as variações, para quando o card não mostra todas */
  let folha
  const abrirFolha = (origem, produto, img) => {
    folha?.remove()
    folha = criar('dialog', 'n-folha')
    folha.setAttribute('aria-label', `Escolher opções de ${produto.nome}`)
    if ('pixPct' in origem.dataset) folha.dataset.pixPct = origem.dataset.pixPct
    folha.nEscolhas = { ...escolhas(origem, produto) }
    const cabeca = criar('div', 'n-folha-topo')
    if (img) { const mini = criar('img'); mini.src = img.currentSrc || img.src; mini.alt = ''; cabeca.append(mini) }
    const fechar = criar('button', 'n-iconbtn', '✕')
    fechar.type = 'button'
    fechar.dataset.nbgFecha = ''
    fechar.setAttribute('aria-label', 'Fechar')
    cabeca.append(criar('h2', 'n-display', produto.nome), fechar)
    folha.append(cabeca)
    if (!produto.semPreco) {
      const preco = criar('strong', 'n-folha-preco n-tabular')
      preco.dataset.preco = ''
      folha.append(preco)
    }
    produto.variacoes.forEach((v, i) => {
      if (v.opcoes.length < 2) return
      const grupo = criar('div', 'n-variacao')
      grupo.dataset.variacao = i
      const linha = criar('div', 'n-size-head')
      const nome = criar('span', 'n-rotulo', `${v.nome}: `)
      const valor = criar('b')
      valor.dataset.escolhido = ''
      nome.append(valor)
      linha.append(nome)
      const grade = criar('div', `n-size-grid${/tamanho/i.test(v.nome) ? '' : ' n-livre'}`)
      grade.setAttribute('role', 'group')
      grade.setAttribute('aria-label', v.nome)
      for (const o of v.opcoes) {
        const b = criar('button', 'n-szb', o)
        b.type = 'button'
        b.dataset.v = i
        b.dataset.opcao = o
        grade.append(b)
      }
      grupo.append(linha, grade)
      folha.append(grupo)
    })
    const ok = criar('button', 'n-btn n-btn-buy n-pixel-step', 'Adicionar à sacola')
    ok.type = 'button'
    folha.append(ok)
    solto.append(folha)
    pintarEscolha(folha, produto)
    pintarVariante(folha, produto)
    folha.addEventListener('nbg:variacao', () => pintarVariante(folha, produto))
    folha.addEventListener('click', (e) => {
      const opcao = e.target.closest('[data-opcao]')
      if (opcao) escolher(folha, produto, opcao)
    })
    ok.addEventListener('click', () => {
      const falta = faltam(folha, produto)
      if (falta.length) { tremer(um(`[data-variacao="${falta[0]}"]`, folha)); return }
      origem.nEscolhas = { ...folha.nEscolhas }
      pintarEscolha(origem, produto)
      pintarVariante(origem, produto)
      folha.close()
      comprar(origem, produto, um('[data-nbg-add]', origem), { img })
    })
    folha.showModal()
  }
  const escolher = (caixa, produto, botao) => {
    const i = Number(botao.dataset.v)
    const escolha = escolhas(caixa, produto)
    if (escolha[i] === botao.dataset.opcao) delete escolha[i]
    else escolha[i] = botao.dataset.opcao
    pintarEscolha(caixa, produto)
    animar(botao, [{ transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: 320, easing: SOCO })
    caixa.dispatchEvent(new CustomEvent('nbg:variacao'))
  }

  for (const caixa of todos('[data-nbg-compra]')) {
    let produto = caixa.dataset.produto ? ler(caixa) : null
    if (produto) pintarEscolha(caixa, produto)
    // A página da peça tem mais o que pintar e cuida do próprio preço
    if (!caixa.hasAttribute('data-nbg-produto')) caixa.addEventListener('nbg:variacao', () => { if (produto) pintarVariante(caixa, produto) })
    caixa.addEventListener('nbg:produto', () => { produto = caixa.dataset.produto ? ler(caixa) : null; caixa.nEscolhas = {}; if (produto) pintarEscolha(caixa, produto) })
    caixa.addEventListener('click', (e) => {
      if (!produto) return
      const opcao = e.target.closest('[data-opcao]')
      if (opcao) { escolher(caixa, produto, opcao); return }
      const botao = e.target.closest('[data-nbg-add]')
      if (!botao || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const img = um('[data-nbg-peca] img, [data-nbg-foto]', caixa) || (caixa.hasAttribute('data-hero-compra') ? um('[data-hero="img"]') : null)
      const falta = faltam(caixa, produto)
      if (!falta.length) { comprar(caixa, produto, botao, { img, quantidade: Number(um('[data-qtd-valor]', caixa)?.textContent || 1) }); return }
      if (caixa.hasAttribute('data-nbg-produto')) {
        const grupo = um(`[data-variacao="${falta[0]}"]`, caixa)
        const aviso = um('[data-nbg-aviso]', caixa)
        aviso.hidden = false
        aviso.textContent = `Escolha: ${falta.map((i) => produto.variacoes[i].nome.toLowerCase()).join(', ')}.`
        grupo.scrollIntoView({ block: 'center', behavior: parado.matches ? 'auto' : 'smooth' })
        tremer(grupo)
        return
      }
      abrirFolha(caixa, produto, img)
    })
    caixa.addEventListener('keydown', (e) => {
      if (e.key === ' ' && e.target.matches('a[data-nbg-add]')) { e.preventDefault(); e.target.click() }
    })
  }

  /* ---------- escolha seu lutador ---------- */
  for (const palco of todos('[data-nbg-lutadores]')) {
    const abas = todos('[role="tab"]', palco)
    const h = (nome) => um(`[data-hero="${nome}"]`, palco)
    const copia = um('[data-hero-compra]', palco)
    const visual = h('visual')
    let atual = 0
    let vez = 0
    const letras = (texto) => {
      const b = h('nome')
      b.replaceChildren()
      b.style.setProperty('--l', Math.max(texto.length, 7))
      b.setAttribute('aria-label', texto)
      ;[...texto].forEach((l, i) => {
        const el = criar('i', '', l === ' ' ? '\u00a0' : l)
        el.setAttribute('aria-hidden', 'true')
        b.append(el)
        animar(el, [{ transform: 'translateY(90%) skewX(-14deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: i * 28, easing: SAI, fill: 'backwards' })
      })
    }
    // A lista da seção traz poucas peças. Quando a do lutador não veio, lê preço e tamanhos na página dela.
    const buscar = (aba) => (aba.nBusca ||= (async () => {
      const d = aba.dataset
      const url = new URL(d.link, location.href)
      if (d.produto || url.origin !== location.origin || !url.pathname.startsWith('/produtos/')) return false
      const previa = new URLSearchParams(location.search).get('theme_installation_id')
      if (previa) url.searchParams.set('theme_installation_id', previa)
      // Loja ocupada às vezes recusa um pedido: tenta mais uma vez antes de desistir
      let r = await fetch(url).catch(() => null)
      if (!r?.ok) {
        await new Promise((ok) => setTimeout(ok, 1200))
        r = await fetch(url)
      }
      // Resposta final com erro não fica guardada: escolher a aba de novo refaz a busca
      if (!r?.ok) throw new Error('busca falhou')
      const peca = um('[data-nbg-produto]', new DOMParser().parseFromString(await r.text(), 'text/html'))
      if (!peca) return false
      const preco = um('[data-product-price]', peca)
      Object.assign(d, peca.dataset, { centavos: preco ? preco.dataset.productPrice : 0 })
      return true
    })().catch(() => { aba.nBusca = null; return false }))
    const completar = (n) => buscar(abas[n]).then((veio) => { if (veio && n === atual) mostrar(abas[n].dataset, true) })
    const mostrar = (d, soDados) => {
      if (!soDados) {
        h('serie').textContent = d.serie
        letras(d.lutador)
      }
      const tem = Boolean(d.produto)
      for (const k of ['produto', 'parcelas', 'pixPct', 'nome', 'url', 'variacoes', 'variantes', 'semPreco']) {
        if (tem && k in d) copia.dataset[k] = d[k]
        else delete copia.dataset[k]
      }
      h('precos').hidden = !tem
      todos('[data-hero-valor]', copia).forEach((el) => { el.hidden = 'semPreco' in d || (el.hasAttribute('data-linha-parcela') && !Number(d.parcelas)) })
      const botao = h('botao')
      botao.href = d.link
      botao.toggleAttribute('data-nbg-add', tem)
      const lugar = h('tamanhos')
      lugar.replaceChildren()
      if (tem) {
        const i = JSON.parse(d.variacoes).findIndex((v) => /tamanho/i.test(v.nome))
        if (i >= 0) for (const o of JSON.parse(d.variacoes)[i].opcoes) {
          const b = criar('button', 'n-size', o)
          b.type = 'button'
          b.dataset.v = i
          b.dataset.opcao = o
          lugar.append(b)
        }
        pintarPreco(copia, Number(d.centavos))
      } else botao.textContent = 'Ver a peça →'
      copia.dispatchEvent(new CustomEvent('nbg:produto'))
    }
    const trocar = async (n, foco) => {
      if (n === atual) {
        // Peça que não carregou: tocar de novo na aba acesa refaz a busca
        if (!abas[n].dataset.produto) completar(n)
        return
      }
      const lado = n > atual ? 1 : -1
      const minha = ++vez
      atual = n
      const aba = abas[n]
      const d = aba.dataset
      abas.forEach((a, i) => { a.setAttribute('aria-selected', i === n); a.tabIndex = i === n ? 0 : -1 })
      if (foco) aba.focus({ preventScroll: true })
      const barra = aba.parentElement
      barra.scrollTo({ left: aba.offsetLeft - (barra.clientWidth - aba.offsetWidth) / 2, behavior: parado.matches ? 'auto' : 'smooth' })
      mostrar(d)
      completar(n)
      const img = h('img')
      const gigante = h('gigante')
      const golpe = h('golpe')
      const nova = new Image()
      nova.src = d.img
      animar(img, [{ transform: 'translateX(-50%)' }, { transform: `translateX(${-50 - 90 * lado}%) rotate(${-12 * lado}deg)`, opacity: 0 }], { duration: 230, easing: 'ease-in', fill: 'forwards' })
      animar(gigante, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${60 * lado}%)`, opacity: 0 }], { duration: 230, easing: 'ease-in', fill: 'forwards' })
      golpe.style.background = d.cor
      const de = lado > 0 ? 'polygon(130% 0,130% 0,100% 100%,100% 100%)' : 'polygon(0 0,0 0,-30% 100%,-30% 100%)'
      const ate = lado > 0 ? 'polygon(0 0,130% 0,100% 100%,-30% 100%)' : 'polygon(0 0,130% 0,100% 100%,-30% 100%)'
      await Promise.all([
        nova.decode?.().catch(() => {}),
        animar(golpe, [{ clipPath: de }, { clipPath: ate }], { duration: 380, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' })?.finished.catch(() => {})
      ])
      if (minha !== vez) return
      visual.style.background = d.cor
      img.src = d.img
      img.alt = `Camiseta ${d.lutador}, vista de costas`
      img.classList.toggle('n-foto', 'foto' in d)
      gigante.textContent = d.lutador
      gigante.style.color = d.letra
      gigante.classList.toggle('n-small', d.lutador.length > 7)
      for (const el of [golpe, img, gigante]) el.getAnimations().forEach((a) => a.cancel())
      img.style.animation = gigante.style.animation = 'none'
      animar(gigante, [{ transform: `translateX(${-45 * lado}%) scale(1.25)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: SAI })
      animar(img, [{ transform: `translateX(${-50 + 80 * lado}%) rotate(${10 * lado}deg) scale(.9)`, opacity: 0 }, { transform: 'translateX(-50%)', opacity: 1 }], { duration: 620, easing: SAI })
    }
    abas.forEach((aba, i) => {
      aba.addEventListener('click', () => trocar(i))
      aba.addEventListener('pointerenter', () => { new Image().src = aba.dataset.img }, { once: true })
    })
    if (abas.length) completar(0)
    abas[0]?.parentElement.addEventListener('keydown', (e) => {
      const n = { ArrowRight: atual + 1, ArrowLeft: atual - 1, Home: 0, End: abas.length - 1 }[e.key]
      if (n == null) return
      e.preventDefault()
      trocar((n + abas.length) % abas.length, true)
    })
    // Deslizar o dedo sobre a peça troca de lutador
    let x0 = null
    visual.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX }, { passive: true })
    visual.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - x0
      if (Math.abs(dx) > 50) trocar((atual + (dx < 0 ? 1 : -1) + abas.length) % abas.length)
    }, { passive: true })
    // Profundidade: nome e peça andam em velocidades diferentes com o mouse e a rolagem
    if (!parado.matches) {
      const peca = h('peca')
      const gigante = h('gigante')
      let mx = 0
      let my = 0
      let pedido = 0
      const pintar = () => {
        pedido = 0
        const rola = Math.min(scrollY, 900)
        peca.style.transform = `translate(${mx * 14}px,${my * 10 + rola * 0.06}px)`
        gigante.style.translate = `${mx * -26}px ${my * -12 + rola * 0.16}px`
      }
      const pedir = () => { pedido ||= requestAnimationFrame(pintar) }
      visual.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return
        const r = visual.getBoundingClientRect()
        mx = (e.clientX - r.left) / r.width - 0.5
        my = (e.clientY - r.top) / r.height - 0.5
        pedir()
      })
      visual.addEventListener('pointerleave', () => { mx = my = 0; pedir() })
      addEventListener('scroll', pedir, { passive: true })
    }
  }

  /* ---------- simulador do combo ---------- */
  for (const painel of todos('[data-nbg-combo]')) {
    const c = (nome) => um(`[data-combo="${nome}"]`, painel)
    const preco = Number(painel.dataset.precoPeca)
    const faixas = (painel.dataset.faixas || '').split(',').filter(Boolean).map((f) => f.split(':').map(Number)).sort((a, b) => a[0] - b[0])
    const pix = Number(painel.dataset.pixPct || 0)
    const passos = todos('[data-pecas]', painel)
    const marcar = (n) => {
      const atual = faixas.filter(([min]) => n >= min).pop()
      const proxima = faixas.find(([min]) => n < min)
      const ganhou = Boolean(atual)
      const pct = ganhou ? atual[1] : 0
      const cheio = preco * n
      const total = cheio - Math.round(cheio * pct / 100)
      passos.forEach((p) => {
        const dentro = Number(p.dataset.pecas) <= n
        p.classList.toggle('n-on', dentro)
        p.classList.toggle('n-next', !dentro)
        p.setAttribute('aria-pressed', Number(p.dataset.pecas) === n)
      })
      c('barra').style.width = `${passos.filter((p) => Number(p.dataset.pecas) <= n).length / passos.length * 100}%`
      c('tem').textContent = `Com ${n}${proxima ? '' : '+'} ${n === 1 ? 'peça' : 'peças'} no combo`
      c('falta').textContent = proxima ? `${ganhou ? `${pct}% ativo · ` : ''}${proxima[0] - n === 1 ? 'Falta 1' : `Faltam ${proxima[0] - n}`} para ${proxima[1]}% OFF` : `${pct}% OFF ativado!`
      c('frase').textContent = `${n} ${n === 1 ? painel.dataset.tipo.replace('peças', 'peça') : painel.dataset.tipo}${ganhou ? ` com ${pct}% OFF` : ''}:`
      const antes = Number(c('total').textContent.replace(/\D/g, ''))
      contar(c('total'), antes, total, (v) => real(Math.round(v)))
      c('cheio').textContent = real(cheio)
      c('cheio').hidden = !ganhou
      if (c('pix')) c('pix').textContent = real(Math.round(total * (100 - pix) / 100))
      if (c('frete')) c('frete').style.width = `${Math.min(100, total / FRETE * 100)}%`
      if (ganhou) animar(c('falta'), [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 420, easing: SOCO })
    }
    passos.forEach((p) => p.addEventListener('click', () => marcar(Number(p.dataset.pecas))))
  }

  /* ---------- página da peça ---------- */
  const pagina = um('[data-nbg-produto]')
  if (pagina) {
    const produto = ler(pagina)
    const palco = um('[data-nbg-palco]', pagina)
    const foto = um('[data-nbg-foto]', pagina)
    const minis = todos('.n-thumb', pagina)
    palco.style.viewTransitionName = 'n-peca'
    let naFoto = 0
    const verFoto = (n) => {
      const mini = minis[n]
      if (!mini || n === naFoto) return
      const lado = n > naFoto ? 1 : -1
      naFoto = n
      minis.forEach((m, i) => { m.classList.toggle('n-on', i === n); if (i === n) m.setAttribute('aria-current', 'true'); else m.removeAttribute('aria-current') })
      const recorte = mini.dataset.recorte === '1'
      palco.classList.toggle('n-photo', !recorte)
      palco.style.background = recorte ? palco.dataset.cor : ''
      foto.src = mini.dataset.img
      foto.alt = um('img', mini).alt || produto.nome
      animar(foto, [{ transform: `translateX(${40 * lado}%) scale(1.06)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: SAI })
    }
    minis.forEach((m, i) => m.addEventListener('click', () => verFoto(i)))
    let x0 = 0
    palco.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX }, { passive: true })
    palco.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - x0
      if (Math.abs(dx) > 50 && minis.length) verFoto((naFoto + (dx < 0 ? 1 : -1) + minis.length) % minis.length)
    }, { passive: true })
    // Lupa: a peça cresce em volta do cursor
    if (matchMedia('(hover: hover)').matches && !parado.matches) {
      palco.addEventListener('pointermove', (e) => {
        const r = palco.getBoundingClientRect()
        foto.style.transformOrigin = `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`
        foto.style.scale = 1.7
      })
      foto.style.transition = 'scale .35s cubic-bezier(.16,1,.3,1)'
      palco.addEventListener('pointerleave', () => { foto.style.scale = '' })
    }
    const qtd = um('[data-qtd-valor]', pagina)
    todos('[data-qtd]', pagina).forEach((b) => b.addEventListener('click', () => {
      const n = Math.max(1, Math.min(99, Number(qtd.textContent) + Number(b.dataset.qtd)))
      qtd.textContent = n
      animar(qtd, [{ transform: `translateY(${-60 * Number(b.dataset.qtd)}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: SAI })
    }))
    const botao = um('[data-nbg-linha-compra] [data-nbg-add]', pagina)
    // O ls.js mostra qualquer resposta de frete que chega. Só a do último pedido, e da
    // variação escolhida, tem retorno: tamanho e CEP podem mudar com pedidos a caminho.
    const idFrete = um('#shipping-variant-id')
    let cotando = 0
    let ultimo = 0
    if (idFrete) {
      const buscar = window.fetch
      window.fetch = async (...pedido) => {
        const corpo = pedido[1]?.body
        if (!(corpo instanceof URLSearchParams) || corpo.get('originShippingCalculation') !== 'productDetail') return buscar(...pedido)
        const id = corpo.get('variant_id')
        const vez = ++ultimo
        cotando++
        const [resposta, erro] = await buscar(...pedido).then(async (r) => { await r.clone().arrayBuffer(); return [r] }).catch((e) => [null, e])
        setTimeout(() => { cotando-- })
        if (vez !== ultimo || id !== idFrete.value) return new Promise(() => {})
        if (erro) throw erro
        return resposta
      }
    }
    pagina.addEventListener('nbg:variacao', () => {
      const falta = faltam(pagina, produto)
      if (!falta.length) um('[data-nbg-aviso]', pagina).hidden = true
      const tam = produto.variacoes.findIndex((v) => /tamanho/i.test(v.nome))
      const meu = pagina.nEscolhas[tam]
      todos('.n-tabela [data-tamanho]').forEach((l) => l.classList.toggle('n-meu', l.dataset.tamanho === meu))
      const variante = achar(pagina, produto)
      if (!variante) return
      pintarVariante(pagina, produto)
      const fixo = um('[data-preco-fixo]')
      if (fixo && !produto.semPreco) fixo.textContent = real(centavos(variante))
      const sku = um('[data-sku]', pagina)
      if (sku && variante.sku) sku.textContent = variante.sku
      if (idFrete && !falta.length && idFrete.value !== String(variante.id)) {
        idFrete.value = variante.id
        // Peso e medida mudam com a variação: o frete mostrado ou a caminho é calculado de novo
        const frete = um('.js-shipping-calculator-response', pagina)
        if (cotando || frete?.offsetParent) {
          frete.style.display = 'none'
          um('.js-calculate-shipping', pagina).click()
        }
      }
      if (variante.image && pagina.nEscolhas[tam] == null) verFoto(minis.findIndex((m) => m.dataset.id === String(variante.image)))
      if (!falta.length && !botao.nOcupado) {
        botao.disabled = !variante.available
        botao.textContent = variante.available ? 'Adicionar à sacola' : 'Esgotado'
      }
    })
    const fixa = um('[data-nbg-fixa]')
    if (fixa) {
      um('button', fixa).addEventListener('click', () => botao.click())
      new IntersectionObserver(([e]) => { fixa.hidden = e.isIntersecting || !celular.matches }, { rootMargin: '0px 0px 100000px 0px' }).observe(um('[data-nbg-linha-compra]', pagina))
    }
  }

  /* ---------- sacola ---------- */
  const meta = um('[data-nbg-frete-meta]')
  let pago = 0
  const pintarMeta = (valor) => {
    if (!meta) return
    pago = valor
    const resta = Math.max(0, FRETE - valor)
    um('[data-falta]', meta).classList.toggle('n-livre-frete', !resta)
    um('[data-falta]', meta).textContent = resta ? `Faltam ${real(resta)}` : 'Liberado!'
    um('[data-barra-frete]', meta).style.width = `${Math.min(100, valor / FRETE * 100)}%`
  }
  if (meta) requestAnimationFrame(() => requestAnimationFrame(() => pintarMeta(Number(meta.dataset.centavos))))
  // Frete grátis por região: com o CEP na tela, vale o mínimo da região dele. CEP de 4 a 7 é Norte, Nordeste e Centro-Oeste.
  const cep = um('[data-nbg-carrinho] .js-shipping-calculator-current-zip')
  const [perto, longe] = (topo?.dataset.freteRegioes || '').split(':').map(Number)
  if (meta && cep && longe) new MutationObserver(() => {
    const digitos = cep.textContent.replace(/\D/g, '')
    FRETE = digitos.length === 8 && !/^[4-7]/.test(digitos) ? perto : longe
    pintarMeta(pago)
  }).observe(cep, { childList: true, characterData: true, subtree: true })
  const tinhaItens = Boolean(um('[data-nbg-carrinho] .n-citem'))
  // Abrir a sacola conta como mudança: cobre a sugestão adicionada com recarregamento
  if (um('[data-nbg-carrinho]')) agendarMudanca(sacolaVazia())
  // Cupom VOLTA5 vale só para sacola de 1 peça; com 2 ou mais, tira o cupom e avisa
  const CUPOM_UMA_PECA = 'VOLTA5'
  const caixaCupom = um('[data-nbg-carrinho] [data-store="coupon-input"]')
  let cupomTentado = ''
  let cupomTentativas = 0
  let cupomEsperas = 0
  let cupomTimer = 0
  const zerarCupom = () => {
    clearTimeout(cupomTimer)
    cupomTimer = 0
    cupomTentado = ''
    cupomTentativas = 0
    cupomEsperas = 0
  }
  const lerCupom = () => {
    const cupom = um('[data-nbg-carrinho] [data-store="coupon-input"]')
    if (!cupom) return null
    const pecas = todos('[data-nbg-carrinho] .js-cart-quantity-input').reduce((n, campo) => n + (Number(campo.value) || 0), 0)
    // A Nuvemshop só esconde a linha ao remover: o código continua no texto
    const linha = um('.js-coupon-applied', cupom)
    const codigo = linha && linha.style.display !== 'none' ? um('.js-coupon-applied-code-text', linha).textContent.trim().toUpperCase() : ''
    return { pecas, codigo, botao: um('.js-remove-coupon', cupom) }
  }
  // Nova tentativa depois de 2 s: só o temporizador chama; botão disabled espera sem gastar tentativa
  const retentarCupom = () => {
    cupomTimer = 0
    const c = lerCupom()
    const chave = c && `${c.pecas}:${c.codigo}`
    if (!c || c.pecas < 2 || c.codigo !== CUPOM_UMA_PECA || chave !== cupomTentado) { zerarCupom(); return }
    if (!c.botao || c.botao.disabled) {
      if (cupomEsperas >= 5) return
      cupomEsperas++
      cupomTimer = setTimeout(retentarCupom, 2000)
      return
    }
    cupomTentativas++
    c.botao.click()
    if (cupomTentativas < 3) cupomTimer = setTimeout(retentarCupom, 2000)
  }
  const conferirCupom = () => {
    const c = lerCupom()
    if (!c) { zerarCupom(); return }
    if (c.pecas < 2 || c.codigo !== CUPOM_UMA_PECA) { zerarCupom(); return }
    const chave = `${c.pecas}:${c.codigo}`
    if (chave !== cupomTentado) {
      clearTimeout(cupomTimer)
      cupomTimer = 0
      cupomTentado = chave
      cupomTentativas = 0
      cupomEsperas = 0
    } else if (cupomTentativas > 0) return
    if (!c.botao || c.botao.disabled) return
    cupomTentativas++
    c.botao.click()
    avisar(`O cupom ${CUPOM_UMA_PECA} vale para 1 peça. Com 2 ou mais, vale o desconto progressivo.`)
    cupomTimer = setTimeout(retentarCupom, 2000)
  }
  // O script da Nuvemshop é async: antes do load, o clique em remover se perde
  if (document.readyState === 'complete') conferirCupom()
  else window.addEventListener('load', conferirCupom)
  if (caixaCupom) new MutationObserver(conferirCupom).observe(caixaCupom, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
  document.addEventListener('cart.updated', () => setTimeout(conferirCupom, 0))
  document.addEventListener('cart.updated', (e) => setTimeout(() => {
    const c = window.LS?.data?.cart
    if (c && meta) pintarMeta((c.subtotal || 0) - (c.discount || 0))
    if (c) todos('[data-combo-selo]').forEach((el) => { el.textContent = c.discount > 0 ? el.dataset.ativo : el.dataset.inativo })
    pulsar()
    // Sacola esvaziada: recarrega para mostrar o convite no lugar da lista
    if (tinhaItens && e.detail && c && !c.subtotal) location.reload()
  }, 0))
  um('[data-nbg-itens]')?.addEventListener('click', (e) => {
    if (e.target.closest('.js-cart-quantity-plus,.js-cart-quantity-minus')) {
      animar(um('input', e.target.closest('.n-qty')), [{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 300, easing: SOCO })
    }
  })

  /* ---------- ajuda: aba acesa conforme a rolagem ---------- */
  const abasAjuda = todos('[data-nbg-abas] .n-tab')
  if (abasAjuda.length) {
    const alvos = abasAjuda.map((a) => a.getAttribute('href').startsWith('#') && um(a.getAttribute('href')))
    const acender = (i) => abasAjuda.forEach((a, n) => a.classList.toggle('n-on', n === i))
    if (alvos.some(Boolean)) {
      acender(Math.max(0, alvos.findIndex((a) => a && `#${a.id}` === location.hash)))
      abasAjuda.forEach((a, i) => a.addEventListener('click', () => acender(i)))
      const olho = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) acender(alvos.indexOf(e.target)) }), { rootMargin: '-35% 0px -55% 0px' })
      alvos.forEach((a) => a && olho.observe(a))
      addEventListener('scroll', () => { if (scrollY < 60) acender(0) }, { passive: true })
    }
  }

  /* ---------- conta: etapas acendem uma a uma, como explicação ---------- */
  for (const caixa of todos('[data-nbg-etapas]')) {
    const etapas = todos('.n-tstep', caixa)
    const pintar = (n) => etapas.forEach((el, i) => { el.classList.toggle('n-done', i < n); el.classList.toggle('n-now', i === n) })
    if (parado.matches) continue
    new IntersectionObserver(([e], o) => {
      if (!e.isIntersecting) return
      o.disconnect()
      etapas.forEach((_, i) => setTimeout(() => pintar(i), 500 + i * 650))
      setTimeout(() => pintar(-1), 500 + etapas.length * 650 + 900)
    }, { threshold: 0.6 }).observe(caixa)
  }

  /* ---------- a foto do card vira a foto da página da peça ---------- */
  let marcada
  document.addEventListener('click', (e) => {
    const link = e.target.closest('.n-pcard a[href], .n-card a[href]')
    if (!link || link.hasAttribute('data-nbg-add')) return
    if (marcada) marcada.style.viewTransitionName = ''
    if (um('[data-nbg-palco]')) um('[data-nbg-palco]').style.viewTransitionName = 'none'
    marcada = um('[data-nbg-peca]', link.closest('.n-pcard, .n-card'))
    if (marcada) marcada.style.viewTransitionName = 'n-peca'
  }, true)
  // O navegador pode pular a transição (página lenta, aba escondida); a página abre do mesmo jeito.
  for (const nome of ['pageswap', 'pagereveal']) addEventListener(nome, (e) => { e.viewTransition?.ready.catch(() => {}); e.viewTransition?.finished.catch(() => {}) })
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return
    cliente = null
    clienteBuscado = false
    clienteEmCurso = null
    clienteRevalidar = true
    if (marcada) marcada.style.viewTransitionName = ''
    if (um('[data-nbg-palco]')) um('[data-nbg-palco]').style.viewTransitionName = 'n-peca'
  })
})()
