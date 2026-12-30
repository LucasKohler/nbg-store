// Foto de listagem do TikTok Shop: troca o fundo cinza-claro por branco puro, 1200x1200, sem texto.
// Só aceita foto que já tem fundo liso claro. Uso: node tiktok/fundo-branco.cjs <pasta fotos do nbg-marketplaces> [filtro]
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const R = process.argv[2], OUT = path.join(__dirname, 'fotos');
// tabela de medidas, close da gola e foto genérica se repetem em dezenas de peças: não entram na galeria
const md5 = f => require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex'), vezes = {};
for (const t of fs.readdirSync(R)) for (const s of fs.readdirSync(path.join(R, t))) for (const f of fs.readdirSync(path.join(R, t, s))) { const h = md5(path.join(R, t, s, f)); vezes[h] = (vezes[h] || 0) + 1; }
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(), rel = [];
  for (const tipo of fs.readdirSync(R)) for (const sku of fs.readdirSync(path.join(R, tipo))) {
    if (process.argv[3] && !sku.includes(process.argv[3])) continue;
    const usadas = [];
    for (const f of fs.readdirSync(path.join(R, tipo, sku)).sort()) {
      if (vezes[md5(path.join(R, tipo, sku, f))] > 30) continue;
      const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(R, tipo, sku, f)).toString('base64');
      const r = await p.evaluate(async src => {
        const i = new Image(); i.src = src; await i.decode(); const W = i.width, H = i.height, N = W * H;
        if (W > H) return null; // tabela
        const c = new OffscreenCanvas(W, H).getContext('2d'); c.drawImage(i, 0, 0); const im = c.getImageData(0, 0, W, H), d = im.data;
        const claro = k => { const o = k * 4, a = d[o], g = d[o + 1], z = d[o + 2]; return Math.min(a, g, z) > 188 && Math.max(a, g, z) - Math.min(a, g, z) < 14 && a - z < 7; };
        let topo = 0; for (let x = 0; x < W; x++) if (claro(x + W * 3)) topo++;
        let lado = 0; const h2 = Math.floor(H * .6); for (let y = 0; y < h2; y++) { if (claro(y * W + 2)) lado++; if (claro(y * W + W - 3)) lado++; }
        if (topo / W < .55 || lado / (2 * h2) < .85) return null;
        const v = new Uint8Array(N), st = []; const push = k => { if (!v[k] && claro(k)) { v[k] = 1; st.push(k); } };
        for (let x = 0; x < W; x++) push(x); for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
        while (st.length) { const k = st.pop(), x = k % W; if (x) push(k - 1); if (x < W - 1) push(k + 1); if (k >= W) push(k - W); if (k < N - W) push(k + W); }
        const m = new OffscreenCanvas(W, H), mc = m.getContext('2d'), md = mc.createImageData(W, H); for (let k = 0; k < N; k++) md.data[k * 4 + 3] = v[k] ? 0 : 255; mc.putImageData(md, 0, 0);
        const e = new OffscreenCanvas(W, H), x = e.getContext('2d'); x.filter = 'blur(.8px)'; x.drawImage(m, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'source-in'; x.drawImage(i, 0, 0);
        const q = new OffscreenCanvas(1200, 1200), z = q.getContext('2d'); z.fillStyle = '#fff'; z.fillRect(0, 0, 1200, 1200); z.imageSmoothingQuality = 'high'; const s = 1200 / H; z.drawImage(e, (1200 - W * s) / 2, 0, W * s, 1200);
        const a = new Uint8Array(await (await q.convertToBlob({ type: 'image/jpeg', quality: .92 })).arrayBuffer()); let t = ''; for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(t);
      }, src);
      if (r) { fs.mkdirSync(path.join(OUT, sku), { recursive: true }); const n = String(usadas.length + 1).padStart(2, '0') + '.jpg'; fs.writeFileSync(path.join(OUT, sku, n), Buffer.from(r, 'base64')); usadas.push(f); }
    }
    rel.push(`${sku}\t${usadas.length}\t${usadas.join(' ')}`);
  }
  fs.writeFileSync(path.join(OUT, 'relatorio.tsv'), rel.join('\n')); await b.close();
  console.log('com foto limpa:', rel.filter(l => l.split('\t')[1] > 0).length, 'sem:', rel.filter(l => l.split('\t')[1] === '0').length);
})();
