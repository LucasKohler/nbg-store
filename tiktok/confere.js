// Reabre rascunhos um por vez, só lendo, e compara com o catálogo. Para no primeiro CAPTCHA.
(() => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  window.V = {}; window.cap = false; window.fim = false;
  window.confere = async (cat, ids) => {
    document.body.innerHTML = '';
    for (const p of cat) {
      if (cap) break;
      const fr = document.createElement('iframe'); fr.style = 'position:absolute;inset:0;width:100%;height:100vh;border:0'; fr.src = '/product/edit/' + ids[p.sku] + '?shop_region=BR'; document.body.append(fr);
      const e = []; await new Promise(r => fr.onload = r);
      const D = () => fr.contentDocument, inp = () => [...D().querySelectorAll('input')], rows = () => [...D().querySelectorAll('tr')].filter(r => r.querySelectorAll('input:not([type=file])').length == 5), T = () => D().body.innerText, P = x => inp().find(i => i.placeholder.startsWith(x))?.value;
      const pronto = () => rows().length == p.skus.length && P('Insira o peso') && D().querySelectorAll('.ProseMirror img').length >= 8 && /Visualização da tabela/.test(T());
      for (let i = 0; i < 100 && !pronto(); i++) { if (/Verifique para continuar|quebra-cabeça/.test(T())) { cap = true; break; } const l = inp(); l[Math.min(i * 3, l.length - 1)]?.scrollIntoView(); await w(300); }
      if (cap) break; await w(800);
      if (rows().map(r => [...r.querySelectorAll('input:not([type=file])')].slice(0, 3).map(i => i.value).join('/')).join() != p.skus.map(s => `10.000/${p.preco}/${s}`).join()) e.push('grade ' + rows().length);
      if (D().querySelector('input.p-input-ele')?.value != p.titulo) e.push('título');
      const im = [...D().querySelectorAll('.ProseMirror img')]; if (im.length != 8) e.push('banners ' + im.length); if (!im.some(i => i.src.includes(p.tipo == 'Samurai' ? 'fbe74148' : '45d936aa'))) e.push('medidas trocadas');
      if ((D().querySelector('.ProseMirror')?.innerText.length || 0) < 500) e.push('descrição curta');
      const dim = ['Insira o peso', 'Comprimento', 'Largura', 'Altura'].map(P).join('/'); if (dim != '300/24/16/4') e.push('pacote ' + dim);
      if (!/Visualização da tabela/.test(T())) e.push('sem tabela');
      if (![...D().querySelectorAll('*')].some(x => !x.children.length && (p.tipo == 'Samurai' ? /Peças masculinas para parte superior - Camisetas Regatas$/ : /Peças masculinas para parte superior - Camisetas$/).test(x.textContent.trim()))) e.push('categoria');
      const gal = [...D().querySelectorAll('[id^=main_image_item]')].filter(x => [...x.querySelectorAll('img')].some(i => /aphluv/.test(i.src))).length; if (gal != p.nf) e.push(`galeria ${gal} de ${p.nf}`);
      if (p.cor && rows().filter(r => r.querySelector('td img')).length != 2) e.push('fotos por cor');
      V[p.sku] = e; fr.remove(); await w(5000);
    }
    window.fim = true;
  };
  window.vst = () => [Object.keys(V).length, 'captcha ' + cap, 'fim ' + fim, Object.entries(V).filter(x => x[1].length).map(x => x[0] + ': ' + x[1].join('; '))];
})();
