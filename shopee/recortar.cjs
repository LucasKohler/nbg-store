// Recorta as peças das fotos reais da loja. Várias fotos têm o mesmo enquadramento,
// então a máscara sai da comparação entre elas e não depende da estampa.
// Uso: node shopee/recortar.cjs <pasta fotos do nbg-marketplaces>
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const R = process.argv[2], OUT = path.join(__dirname, 'recortes');
const uri = f => 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');
const G = [
  { nome: 'samurai', dir: 'Samurai/SAM-', modo: 'fundoClaro', base: ['AKAZA','GOJO','IORI-YAGAMI','SUB-ZERO','SCORPION','TERRY-BOGARD','WOLVERINE','RAIDEN','RYU','KOKUSHIBO','VENOM','SUKUNA'], sai: ['AKAZA','GOJO','IORI-YAGAMI','SUB-ZERO','SCORPION','TERRY-BOGARD','RAIDEN','RYU','KOKUSHIBO'] },
  { nome: 'tradicional', dir: 'Tradicional/TRA-', modo: 'pecaEscura', lim: 62, base: ['WOLVERINE','GAMBIT','CICLOPE','VAMPIRA','TEMPESTADE','NOTURNO','MAGNETO','BLASTOISE','CHARIZARD','EEVEE','GENGAR','HITMONLEE','KADABRA','VENOSSAUR','PIKACHU','ARCANINE'], sai: ['WOLVERINE','GAMBIT','CICLOPE','VAMPIRA','NOTURNO','TEMPESTADE'] },
  // Fundo escuro demais para comparar: contorno da camiseta de trás traçado à mão (todas usam o mesmo mockup).
  { nome: 'kit', dir: 'Tradicional/TRA-', modo: 'contorno', base: ['YUSUKE'], sai: ['YUSUKE','KURAMA','HIEI','KENSHIN-HIMURA','CLOUD'],
    pts: [[555,356],[584,373],[633,385],[683,387],[733,380],[770,364],[794,355],[856,384],[898,405],[929,448],[966,510],[985,540],[985,661],[955,690],[918,714],[884,719],[879,754],[889,940],[897,1052],[898,1131],[436,1127],[437,1065],[444,916],[449,754],[446,709],[398,684],[337,647],[315,624],[343,569],[381,513],[406,464],[427,434],[461,403],[504,378]] },
];
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
  for (const g of G) {
    const arq = n => path.join(R, g.dir + n, '01.jpg');
    const r = await p.evaluate(async ({ fotos, sai, modo, lim, pts }) => {
      const load = s => new Promise(o => { const i = new Image(); i.onload = () => o(i); i.src = s; });
      const px = i => { const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); };
      const ims = []; for (const f of fotos) ims.push(px(await load(f)));
      const W = ims[0].width, H = ims[0].height, ok = ims.filter(i => i.width === W && i.height === H), N = W * H;
      const dentro = new Uint8Array(N);
      if (modo !== 'contorno') for (let k = 0; k < N; k++) {
        const o = k * 4, l = ok.map(({ data: d }) => d[o] * .3 + d[o + 1] * .59 + d[o + 2] * .11).sort((a, b) => a - b);
        if (modo === 'fundoClaro') { const d = ok[0].data; dentro[k] = !(l[1] > 178 && d[o] - d[o + 2] < 9); }
        else dentro[k] = l[Math.floor(l.length * .8)] < lim || l[Math.floor(l.length * .55)] < lim * .72;
      }
      // fica com o maior bloco e preenche os buracos (a estampa)
      const rot = (alvo, borda) => { const v = new Int32Array(N); let id = 0, best = 0, bn = 0; const st = [];
        for (let s = 0; s < N; s++) { if (dentro[s] !== alvo || v[s]) continue; id++; let n = 0, toca = 0; st.push(s); v[s] = id;
          while (st.length) { const q = st.pop(), x = q % W; n++; if (x === 0 || x === W - 1 || q < W || q >= N - W) toca = 1;
            for (const t of [x ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) if (t >= 0 && t < N && !v[t] && dentro[t] === alvo) { v[t] = id; st.push(t); } }
          if (borda) { if (!toca && (modo === 'pecaEscura' || n < 400)) for (let q = 0; q < N; q++) if (v[q] === id) dentro[q] = 1; }
          else if (n > bn) { bn = n; best = id; } }
        if (!borda) for (let q = 0; q < N; q++) dentro[q] = v[q] === best ? 1 : 0; };
      const morf = (r, val) => { const c = dentro.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (c[y * W + x] !== val) continue; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (i * i + j * j <= r * r && X >= 0 && Y >= 0 && X < W && Y < H) dentro[Y * W + X] = val; } } };
      if (modo === 'pecaEscura') { morf(3, 0); rot(1, false); morf(3, 1); rot(0, true); morf(5, 1); rot(0, true); morf(6, 0); }
      else if (modo === 'fundoClaro') { rot(1, false); rot(0, true); morf(1, 0); }
      const m = new OffscreenCanvas(W, H), mc = m.getContext('2d'), md = mc.createImageData(W, H);
      for (let k = 0; k < N; k++) md.data[k * 4 + 3] = dentro[k] * 255; mc.putImageData(md, 0, 0);
      if (pts) { mc.beginPath(); pts.forEach(([x, y]) => mc.lineTo(x, y)); mc.fill(); }
      const res = [];
      for (const s of sai) { const i = await load(s), c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.filter = 'blur(1px)'; x.drawImage(m, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'source-in'; x.drawImage(i, 0, 0);
        const bl = await c.convertToBlob({ type: 'image/webp', quality: .93 }); const a = new Uint8Array(await bl.arrayBuffer()); let t = ''; for (let q = 0; q < a.length; q += 8192) t += String.fromCharCode(...a.subarray(q, q + 8192)); res.push(btoa(t)); }
      return { res, W, H, usadas: ok.length };
    }, { fotos: g.base.map(n => uri(arq(n))), sai: g.sai.map(n => uri(arq(n))), modo: g.modo, lim: g.lim, pts: g.pts });
    r.res.forEach((d, i) => fs.writeFileSync(path.join(OUT, `${g.nome}-${g.sai[i].toLowerCase()}.webp`), Buffer.from(d, 'base64')));
    console.log(g.nome, r.W, r.H, 'fotos usadas:', r.usadas);
  }
  await b.close();
})();
