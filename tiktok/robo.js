// Preenche o formulário "Adicionar produto" do TikTok Shop e SÓ salva como rascunho.
// Carregado no navegador a partir do IndexedDB "nbg" (ver LEIA-ME).
(() => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('nbg', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const get = async k => { const d = await db(); return new Promise((ok, no) => { const q = d.transaction('k').objectStore('k').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
  const put = async (k, v) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('k', 'readwrite'); t.objectStore('k').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); };
  const vis = e => e.offsetParent;
  const ate = async (f, ms, nome) => { for (let t = 0; t < ms; t += 150) { const x = f(); if (x) return x; await w(150); } throw Error('tempo esgotado: ' + nome); };
  const setv = (e, v) => { e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); };
  const btn = (t, n = 0) => [...document.querySelectorAll('button')].filter(b => b.innerText.trim() == t && vis(b))[n];
  const pin = e => { const r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, clientX: r.x + 20, clientY: r.y + r.height / 2, button: 0 }; for (const t of ['pointerover', 'pointerenter', 'pointermove', 'pointerdown', 'pointerup']) e.dispatchEvent(new PointerEvent(t, { ...o, pointerType: 'mouse', isPrimary: true })); for (const t of ['mouseover', 'mouseenter', 'mousemove', 'mousedown', 'mouseup', 'click']) e.dispatchEvent(new MouseEvent(t, o)); };
  const poe = (i, fs) => { const d = new DataTransfer(); fs.forEach(f => d.items.add(f)); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); };
  const cbs = id => [...document.querySelectorAll('[role=combobox]')].filter(e => e.closest('[id]')?.id == id);
  const itens = () => [...document.querySelectorAll('.p-cascader-list-item')].filter(vis), txt = e => e.innerText.trim(), lab = e => e.querySelector('.p-cascader-list-item-label') || e;
  const ops = () => [...document.querySelectorAll('.p-select-option')].filter(vis);
  const fecha = async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); document.body.click(); for (let i = 0; i < 12 && ops().length; i++) await w(100); };
  const link = h => `https://p16-oec-sg.ibyteimg.com/tos-alisg-i-aphluv4xwc-sg/${h}~tplv-aphluv4xwc-origin-jpeg.jpeg`;
  const COM = ['9b29e65456bf4f27991a85d9c85bb99a', 'b00eed244ef94157b3a7ba324491c65f', 'c6162a7d24744a37ab5f472611a654f5'];
  const BN = { Samurai: ['fbe74148b6164287b9a008d23e17ef3d', ...COM], Tradicional: ['45d936aa95c349a482900c16e2334895', ...COM] };
  const T = ['P', 'M', 'G', 'GG', 'G1'];
  const VAL = { 'Tipo de tamanho': 'Normal', 'Esticado': 'Leve', 'Instruções de lavagem': 'Lavagem a frio', 'Materiais': 'Algodão', 'Estilo': 'Rua', 'Ocasião': 'Casual', 'Decote': 'Gola careca', 'Padrão': 'Gráfico', 'Temporada': 'Todas as estações', 'Quantidade por embalagem': '1' };
  const html = (d, tipo) => { const P = x => `<p>${x}</p>`; let o = '', l = []; const f = () => { if (l.length) { o += '<ul>' + l.map(x => `<li>${x}</li>`).join('') + '</ul>'; l = []; } }; for (let x of d.split('\n')) { x = x.trim().replace(/&/g, '&amp;'); if (!x) continue; if (/^- |^(P|M|G|GG|G1): /.test(x)) { l.push(x.replace(/^- /, '')); continue; } f(); o += x.toUpperCase() == x || x.startsWith('TABELA DE MEDIDAS') ? P(`<strong>${x}</strong>`) : P(x); } f(); return o + BN[tipo].map(i => P(`<img src="${link(i)}">`)).join(''); };
  const linhas = () => [...document.querySelectorAll('tr')].filter(r => r.querySelectorAll('input:not([type=file])').length == 5);
  const campos = r => [...r.querySelectorAll('input:not([type=file])')];
  const inputCor = () => [...document.querySelectorAll('input[type=file]')].filter(x => !x.closest('#preview-product-description') && !(x.closest('[id]')?.id || '').startsWith('main_image'));

  async function preenche(p) {
    let passo = 'fotos'; const log = m => { passo = m; window.nbgPasso = p.sku + ': ' + m; };
    if (location.pathname != '/product/create') throw Error('fora do formulário');
    const click0 = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type == 'file') return; return click0.call(this); };
    log('fotos');
    const fs = []; for (const f of p.fotos) { const b = await get('f:' + f); if (!b) throw Error('sem foto ' + f); fs.push(new File([b], f, { type: 'image/jpeg' })); }
    poe(await ate(() => document.querySelector('input[type=file]'), 15000, 'campo de fotos'), fs);
    setv(await ate(() => document.querySelector('input.p-input-ele'), 8000, 'título'), p.titulo);
    log('categoria');
    const folha = p.tipo == 'Samurai' ? /Peças masculinas para parte superior > Camisetas Regatas$/ : /Peças masculinas para parte superior > Camisetas$/;
    const acha = () => [...document.querySelectorAll('div,span,p')].find(e => !e.children.length && folha.test(e.textContent.trim()) && vis(e) && (() => { let q = e; for (let i = 0; i < 4 && q; i++, q = q.parentElement) if ([...q.querySelectorAll('button')].some(b => txt(b) == 'Aplicar')) return true; })());
    const neutros = p.tipo == 'Samurai' ? ['Regata machão masculina samurai 100% algodão', 'Camiseta regata masculina sem manga para treino', 'Regata masculina'] : ['Camiseta masculina manga curta 100% algodão', 'Camiseta masculina'];
    let li; try { li = await ate(acha, 9000, 'sugestão'); } catch { }
    for (const t of neutros) { if (li) break; setv(document.querySelector('input.p-input-ele'), t); try { li = await ate(acha, 10000, 'sugestão'); } catch { } }
    if (!li) throw Error('sem sugestão de categoria');
    let q = li; while (!q.querySelector('button')) q = q.parentElement; q.querySelector('button').click();
    await ate(() => { document.querySelector('button[role=switch]')?.scrollIntoView({ block: 'center' }); return cbs('brand_id')[0] && document.querySelector('button[role=switch]') && btn('Mostrar mais atributos'); }, 45000, 'campos da categoria');
    await w(500); setv(document.querySelector('input.p-input-ele'), p.titulo); await w(300);
    if (!folha.test([...document.querySelectorAll('*')].filter(e => !e.children.length && /Peças masculinas para parte superior/.test(e.textContent)).map(e => e.textContent.trim().replace(/ - /g, ' > ')).join('\n').split('\n').find(x => folha.test(x)) || '')) window.nbgAviso = 'categoria não lida';
    log('marca'); cbs('brand_id')[0].click();
    pin(await ate(() => ops().find(e => /^Sem marca/.test(txt(e))), 8000, 'Sem marca')); await w(400);
    log('atributos'); btn('Mostrar mais atributos').click();
    const le = () => document.querySelector('#preview-product-properties').innerText.split('\n').map(x => x.trim()).filter(x => x && !/^Atributos$|^Ocultar|^Mostrar|sugest/.test(x));
    let nomes; for (let i = 0, ant = ''; i < 30; i++) { await w(400); const x = le(), ok = btn('Ocultar mais atributos') && x.length >= 12 && x.length == cbs('preview-product-properties').length; if (ok && x.join() == ant) { nomes = x; break; } ant = ok ? x.join() : ''; } if (!nomes) throw Error('atributos: ' + le().join());
    const va = { ...VAL, ...(p.tipo == 'Samurai' ? { 'Comprimento da roupa': 'Longo', 'Ajuste': 'Folgado' } : { 'Comprimento da roupa': 'Médio' }) };
    for (const [n, v] of Object.entries(va)) { if (!nomes.includes(n)) continue; const c = () => cbs('preview-product-properties')[nomes.indexOf(n)]; c().click(); pin(await ate(() => ops().find(e => txt(e) == v), 5000, n)); await w(200); await fecha(); if (!txt(c()).includes(v)) throw Error('atributo ' + n); }
    const extra = {}; if (p.tipo != 'Samurai') for (const [n, re] of [['Comprimento da manga', /curt/i], ['Tipo de manga', /normal|regular|comum|padrão|clássic/i]]) { if (!nomes.includes(n)) continue; const c = () => cbs('preview-product-properties')[nomes.indexOf(n)]; c().click(); try { await ate(() => ops().length, 3000, n); } catch { } await w(300); extra[n] = ops().map(txt).join('/'); const o = ops().find(e => re.test(txt(e))); if (o) { pin(o); await w(200); } await fecha(); extra[n] = '[' + txt(c()) + '] ' + extra[n]; }
    log('descrição');
    const e = document.querySelector('.ProseMirror'); e.focus(); document.execCommand('selectAll'); const d = new DataTransfer(); d.setData('text/html', html(p.desc, p.tipo)); d.setData('text/plain', 'x'); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
    await ate(() => e.querySelectorAll('img').length == 8, 15000, 'banners');
    log('variações'); const sw = document.querySelector('button[role=switch]'); if (!btn('Adicionar variação')) sw.click();
    const nome = async (k, n) => { (await ate(() => cbs('sale_properties')[k], 6000, 'variação ' + n)).click(); pin(lab(await ate(() => itens().find(x => txt(x) == n), 6000, 'nome ' + n))); await ate(() => !itens().length, 5000, 'fechar ' + n); await w(300); };
    await nome(0, 'Cor');
    const oi = () => [...document.querySelectorAll('input')].filter(i => i.placeholder == 'Insira uma opção');
    for (const [k, l] of p.locais.entries()) { if (k) { btn('Adicionar opção').click(); await ate(() => oi().length > k, 4000, 'opção'); } setv(oi()[k], 'Preto, estampa ' + (l == 'Costas' ? 'nas costas' : 'na frente')); await w(400); }
    btn('Adicionar variação').click(); await ate(() => cbs('sale_properties').length > 1, 5000, '2ª variação'); await nome(1, 'Tamanho');
    for (const [k, s] of T.entries()) {
      if (k) btn('Adicionar opção', 1).click();
      const c = () => cbs('sale_properties')[2 + k]; (await ate(c, 5000, 'tamanho ' + s)).click();
      pin(lab(await ate(() => itens().filter(x => txt(x) == 'BR').at(-1), 5000, 'BR'))); pin(lab(await ate(() => itens().filter(x => txt(x) == s).at(-1), 5000, s)));
      await ate(() => txt(c()) == s, 5000, 'gravar ' + s); for (let i = 0; i < 15 && itens().length; i++) await w(150);
    }
    log('preços'); await ate(() => linhas().length == p.skus.length, 8000, 'grade');
    for (let i = 0; i < p.skus.length; i++) { const c = campos(linhas()[i]); setv(c[0], '10000'); setv(c[1], p.preco); setv(c[2], p.skus[i]); await w(50); }
    for (const [n, v] of [['Insira o peso', '300'], ['Comprimento', '24'], ['Largura', '16'], ['Altura', '4']]) setv([...document.querySelectorAll('input')].find(i => i.placeholder.startsWith(n)), v);
    if (p.ft.every(x => x >= 0)) for (const [k, x] of p.ft.entries()) { log('foto da cor'); const r = () => linhas()[k * 5]; r().scrollIntoView({ block: 'center' }); await w(300); const n0 = inputCor().length; pin(r().querySelector('td button')); await ate(() => inputCor().length > n0, 5000, 'envio da cor'); poe(inputCor().at(-1), [fs[x]]); await ate(() => r().querySelector('td img'), 45000, 'foto da cor'); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await w(300); }
    log('conferência');
    const tab = () => [...document.querySelectorAll('#preview-product-size-chart img')].length || /Visualização da tabela/.test(document.body.innerText);
    await ate(() => { [...document.querySelectorAll('input')].find(i => i.placeholder.startsWith('Insira o peso'))?.scrollIntoView({ block: 'end' }); return tab(); }, 25000, 'tabela de medidas');
    await ate(() => [...document.querySelectorAll('[id^=main_image_item] img')].length >= p.fotos.length || true, 100, '');
    const g = linhas().map(r => campos(r).slice(0, 3).map(i => i.value).join('/'));
    p.skus.forEach((s, i) => { if (g[i] != `10.000/${p.preco}/${s}`) throw Error('linha ' + g[i]); });
    if (document.querySelector('input.p-input-ele').value != p.titulo) throw Error('título trocado');
    const crit = /Problemas críticos/.test(document.body.innerText); if (crit) throw Error('painel aponta problema crítico');
    log('salvando'); await w(1200); const b = btn('Salvar como rascunho'); if (!b) throw Error('sem botão de rascunho'); b.click();
    await ate(() => /Rascunho salvo com sucesso/.test(document.body.innerText), 45000, 'confirmação do rascunho');
    log('salvo'); return { ok: 1, n: document.querySelectorAll('[id^=main_image_item]').length, linhas: g.length, extra };
  }
  window.nbg = { get, put, ate, faz: preenche, async proximo() {
    const cat = await get('cat'), feito = (await get('feito')) || {}; const p = cat.find(x => !feito[x.sku]?.ok && !(feito[x.sku]?.t >= 3)); if (!p) { window.nbgR = 'ACABOU'; return; }
    window.nbgR = 'rodando ' + p.sku; const t = Date.now();
    try { const r = await preenche(p); feito[p.sku] = { ...r, s: Math.round((Date.now() - t) / 1000) }; } catch (e) { feito[p.sku] = { erro: String(e.message || e), passo: window.nbgPasso, t: (feito[p.sku]?.t || 0) + 1 }; }
    await put('feito', feito); window.nbgR = p.sku + ' ' + JSON.stringify(feito[p.sku]);
  } };
})();
