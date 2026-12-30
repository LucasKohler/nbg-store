// Troca a categoria feminina pela masculina nos rascunhos, um por vez. SÓ salva como rascunho e só se o resto continuar igual.
(() => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  window.K = {}; window.kcap = false; window.kfim = false;
  window.corrige = async (cat, ids) => {
    document.body.innerHTML = '';
    for (const p of cat) {
      const fr = document.createElement('iframe'); fr.style = 'position:absolute;inset:0;width:100%;height:100vh;border:0'; fr.src = '/product/edit/' + ids[p.sku] + '?shop_region=BR'; document.body.append(fr);
      await new Promise(r => fr.onload = r);
      const D = () => fr.contentDocument, T = () => D().body.innerText, txt = e => e.innerText.trim(), inp = () => [...D().querySelectorAll('input')], P = x => inp().find(i => i.placeholder.startsWith(x))?.value;
      const btn = t => [...D().querySelectorAll('button')].filter(b => txt(b) == t && b.offsetParent)[0];
      const folhas = re => [...D().querySelectorAll('span,div,p')].filter(e => !e.children.length && re.test(e.textContent.trim()) && e.offsetParent);
      const ate = async (f, ms, n) => { for (let t = 0; t < ms; t += 250) { if (/Verifique para continuar|quebra-cabeça/.test(T())) { window.kcap = true; throw Error('captcha'); } const x = f(); if (x) return x; await w(250); } throw Error('tempo: ' + n); };
      const grade = () => [...D().querySelectorAll('tr')].filter(r => r.querySelectorAll('input:not([type=file])').length == 5).map(r => [...r.querySelectorAll('input:not([type=file])')].slice(0, 3).map(i => i.value).join('/')).join();
      const certo = p.skus.map(s => `10.000/${p.preco}/${s}`).join(), rola = () => { const l = inp(); l[Math.floor(Math.random() * l.length)]?.scrollIntoView(); return true; };
      const vals = () => [...D().querySelectorAll('[role=combobox]')].filter(e => e.closest('[id]')?.id == 'preview-product-properties').map(txt).filter(Boolean);
      try {
        await ate(() => rola() && grade() == certo && btn('Mostrar mais atributos'), 40000, 'abrir');
        await ate(() => { inp().find(i => i.placeholder.startsWith('Insira o peso'))?.scrollIntoView({ block: 'end' }); return /Visualização da tabela/.test(T()); }, 25000, 'tabela antes'); await w(500);
        folhas(/Blusas femininas - Camisetas$/)[0]?.scrollIntoView({ block: 'center' }); await w(600);
        if (!folhas(/Blusas femininas - Camisetas$/).length) throw Error('categoria não é a feminina');
        const MASC = /^Moda masculina e roupas íntimas > Peças masculinas para parte superior > Camisetas$/;
        if (!folhas(MASC).length) (await ate(() => folhas(/^\d+ sugest(ão|ões)$/)[0], 12000, 'sugestões')).click();
        let q = await ate(() => folhas(MASC)[0], 8000, 'sugestão masculina'); while (!q.querySelector('button')) q = q.parentElement; if ([...q.querySelectorAll('button')].filter(b => txt(b) == 'Aplicar').length != 1) throw Error('botão ambíguo'); q.querySelector('button').click();
        (await ate(() => /Alterar categoria do produto/.test(T()) && btn('Continuar'), 8000, 'confirmar')).click();
        await ate(() => folhas(/Peças masculinas para parte superior - Camisetas$/)[0], 20000, 'categoria nova'); await w(2500);
        const mais = btn('Mostrar mais atributos'); if (mais) { mais.scrollIntoView({ block: 'center' }); mais.click(); await w(1500); }
        const falta = ['Rua', 'Algodão', 'Gráfico', 'Gola careca', 'Leve', 'Todas as estações', '1', 'Casual', 'Lavagem a frio', 'Médio', 'Manga curta'].filter(v => !vals().includes(v)); if (falta.length || vals().filter(v => v == 'Normal').length != 2) throw Error('atributos: ' + falta + ' | ' + vals());
        const img = await ate(() => { inp().find(i => i.placeholder.startsWith('Insira o peso'))?.scrollIntoView({ block: 'end' }); return folhas(/^Carregue uma imagem$/)[0]; }, 15000, 'medidas'); img.scrollIntoView({ block: 'center' }); await w(400);
        for (let i = 0; i < 2 && !/Visualização da tabela/.test(T()); i++) { const r = folhas(/^Carregue uma imagem$/)[0]?.closest('label')?.querySelector('input'); if (r && !r.checked) r.click(); await w(2000); }
        if (!/Visualização da tabela/.test(T())) {
          let q = folhas(/^Carregue uma imagem$/)[0].closest('label'); while (q && !/Envie uma imagem da sua tabela/.test(q.innerText)) q = q.parentElement;
          const c = [...q.querySelectorAll('input[type=file]')]; if (c.length != 1) throw Error('campos de envio: ' + c.length);
          const W = fr.contentWindow, d = new W.DataTransfer(); d.items.add(new W.File([MEDIDAS], 'medidas-tradicional.jpg', { type: 'image/jpeg' })); c[0].files = d.files; c[0].dispatchEvent(new W.Event('change', { bubbles: true }));
          await ate(() => /Visualização da tabela/.test(T()), 30000, 'envio das medidas'); await w(1500);
        }
        if (grade() != certo) throw Error('grade mudou'); if (D().querySelectorAll('.ProseMirror img').length != 8) throw Error('banners'); if (D().querySelector('input.p-input-ele').value != p.titulo) throw Error('título');
        if (['Insira o peso', 'Comprimento', 'Largura', 'Altura'].map(P).join('/') != '300/24/16/4') throw Error('pacote'); if (/Problemas críticos/.test(T())) throw Error('problema crítico');
        await w(1000); const s = btn('Salvar como rascunho'); if (!s) throw Error('sem botão de rascunho'); s.click();
        let ok = false; for (let i = 0; i < 160 && !ok; i++) { await w(250); try { ok = /Rascunho salvo com sucesso/.test(T()) || /has_draft=1/.test(fr.contentWindow.location.search); } catch { } } if (!ok) throw Error('sem confirmação'); await w(2500); K[p.sku] = 'ok';
      } catch (e) { K[p.sku] = String(e.message); }
      fr.remove(); if (kcap) break; await w(5000);
    }
    window.kfim = true;
  };
  window.kst = () => [Object.values(K).filter(x => x == 'ok').length, 'captcha ' + kcap, 'fim ' + kfim, Object.entries(K).filter(x => x[1] != 'ok')];
})();
