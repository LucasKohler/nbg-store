// Fila: roda robo.js em quadros da própria página do painel, uma peça por quadro, sempre como rascunho.
(() => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  window.nbgFila = async (n, max = 999) => {
    const robo = await nbg.get('robo'), cat = await nbg.get('cat'), F = window.nbgF = (await nbg.get('feito')) || {}; const presos = new Set(); let usados = 0; window.nbgPara = false; window.nbgVivos = n;
    document.body.innerHTML = ''; document.body.style = 'margin:0;display:flex;height:100vh;overflow:hidden';
    const um = async k => {
      while (!window.nbgPara && usados < max) {
        const p = cat.find(x => !F[x.sku]?.ok && !presos.has(x.sku) && !(F[x.sku]?.t >= 3)); if (!p) break;
        presos.add(p.sku); usados++; const t = Date.now(); const fr = document.createElement('iframe'); fr.style = `position:absolute;top:0;left:${k * 100 / n}%;width:100%;height:${n * 100}%;transform:scale(${1 / n});transform-origin:0 0;border:0`; fr.src = '/product/create?shop_region=BR'; document.body.append(fr);
        try {
          await new Promise(r => fr.onload = r); const W = fr.contentWindow;
          await (async () => { for (let i = 0; i < 100; i++) { if (W.document.querySelector('input[type=file]') && W.document.querySelector('input.p-input-ele')) return; await w(300); } throw Error('formulário não abriu: ' + W.document.title); })();
          await w(1500); W.eval(robo); const r = await W.nbg.faz(p); F[p.sku] = { ...r, s: Math.round((Date.now() - t) / 1000) }; await w(800);
        } catch (e) { F[p.sku] = { erro: String(e.message || e), passo: fr.contentWindow?.nbgPasso, t: (F[p.sku]?.t || 0) + 1 }; }
        presos.delete(p.sku); await nbg.put('feito', F); fr.remove(); await w(1500);
      }
      window.nbgVivos--;
    };
    for (let k = 0; k < n; k++) { um(k); await w(4000); }
  };
  window.nbgStatus = () => { const v = Object.entries(window.nbgF || {}); return ['ok ' + v.filter(x => x[1].ok).length, 'vivos ' + window.nbgVivos, v.filter(x => !x[1].ok).map(x => x[0] + ':' + x[1].erro + '@' + x[1].passo + ' t' + x[1].t), [...document.querySelectorAll('iframe')].map(f => f.contentWindow.nbgPasso), v.slice(-3).map(x => x[0] + ' ' + x[1].s + 's')]; };
})();
