// Camisetas tradicionais em fundo branco, 1200x1200, sem texto. O contorno foi traçado à mão: cada família usa o mesmo mockup.
// Uso: node tiktok/tradicional.cjs <pasta fotos do nbg-marketplaces>
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const F = [
  { sku: ['WOLVERINE','GAMBIT','CICLOPE','VAMPIRA','NOTURNO','TEMPESTADE','MAGNETO','BLASTOISE','CHARIZARD','EEVEE','GENGAR','HITMONLEE','KADABRA','VENOSSAUR','PIKACHU','ARCANINE'],
    pts: [[472,90],[500,108],[540,121],[585,126],[630,121],[668,110],[703,89],[760,108],[815,134],[861,180],[898,226],[943,302],[992,395],[935,448],[862,503],[831,470],[832,600],[836,760],[846,970],[677,989],[675,1100],[676,1185],[420,1190],[165,1185],[172,1000],[179,800],[180,692],[100,647],[31,597],[62,545],[94,484],[143,398],[172,362],[241,324],[312,187],[347,152],[402,122]] },
  { sku: ['YUSUKE','KURAMA','HIEI','KENSHIN-HIMURA','CLOUD','GENKAI','KUWABARA','MUKURO','RAIZEN','SENSUI','TOGURO','SEPHIROTH','SHISHIO','SQUALL','METAL-SLUG','METAL-SLUG-2','METAL-SLUG-3','TARTARUGAS-NINJA'],
    pts: [[555,356],[584,373],[633,385],[683,387],[733,380],[770,364],[794,355],[856,384],[898,405],[929,448],[966,510],[985,540],[985,661],[955,690],[918,714],[884,719],[879,754],[889,940],[895,1092],[437,1090],[444,916],[449,754],[446,709],[398,684],[337,647],[315,624],[343,569],[381,513],[406,464],[427,434],[461,403],[504,378]] },
];
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
  for (const { sku, pts } of F) for (const s of sku) {
    const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(process.argv[2], 'Tradicional', 'TRA-' + s, '01.jpg')).toString('base64');
    const r = await p.evaluate(async ({ src, pts }) => {
      const i = new Image(); i.src = src; await i.decode(); if (i.width !== 1024 || i.height !== 1280) throw new Error('mockup diferente');
      const area = pts.reduce((t, a, n) => { const q = pts[(n + 1) % pts.length]; return t + a[0] * q[1] - q[0] * a[1]; }, 0), g = area > 0 ? 1 : -1;
      pts = pts.map((a, n) => { const o = pts[(n + pts.length - 1) % pts.length], q = pts[(n + 1) % pts.length], dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy); return [a[0] - g * dy / l * 5, a[1] + g * dx / l * 5]; }); // 5 px para dentro: tira o filete do fundo
      const X = pts.map(a => a[0]), Y = pts.map(a => a[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), k = 1060 / Math.max(x1 - x0, y1 - y0);
      const c = document.createElement('canvas'); c.width = c.height = 1200; const z = c.getContext('2d'); z.imageSmoothingQuality = 'high';
      z.translate(600 - (x0 + x1) / 2 * k, 600 - (y0 + y1) / 2 * k); z.scale(k, k);
      z.beginPath(); pts.forEach((a, n) => { z[n ? 'lineTo' : 'moveTo'](a[0], a[1]); }); z.closePath(); z.clip(); z.drawImage(i, 0, 0);
      const q = document.createElement('canvas'); q.width = q.height = 1200; const y = q.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, 1200, 1200); y.drawImage(c, 0, 0);
      return [q.toDataURL('image/jpeg', .92), c.toDataURL('image/webp', .92)].map(u => u.split(',')[1]);
    }, { src, pts });
    const d = path.join(__dirname, 'fotos', 'TRA-' + s); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '01.jpg'), Buffer.from(r[0], 'base64'));
    if (s === 'WOLVERINE') fs.writeFileSync(path.join(__dirname, 'loja', 'recorte-wolverine.webp'), Buffer.from(r[1], 'base64')); // usado nas artes
  }
  await b.close(); console.log('tradicionais:', F.reduce((n, f) => n + f.sku.length, 0));
})();
