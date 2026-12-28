// Capa do Facebook a partir do banner do YouTube. Uso: node design/facebook/gerar.cjs [pasta da prévia]
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const b64 = f => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', f)).toString('base64');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
  const W = 2050, H = 780, k = W / 2560; // o celular mostra só os 1387 px do meio, e a foto do perfil cobre o centro da metade de baixo: o texto fica acima de 380 px
  await p.setViewportSize({ width: W, height: H });
  await p.setContent(`<body style="margin:0;overflow:hidden"><img src="${b64('banners/youtube.png')}" style="position:absolute;left:0;top:${-400 * k}px;width:${W}px">`, { waitUntil: 'load' });
  const capa = path.join(__dirname, 'capa.jpg');
  await p.screenshot({ path: capa, type: 'jpeg', quality: 94 });
  if (process.argv[2]) {
    const c = 'data:image/jpeg;base64,' + fs.readFileSync(capa).toString('base64'), f = b64('instagram/perfil/perfil.png');
    await p.setViewportSize({ width: 1340, height: 480 });
    await p.setContent(`<body style="margin:0;background:#fff"><div style="position:absolute;left:10px;top:10px;width:820px;height:312px;background:url(${c}) center/cover"></div><img src="${f}" style="position:absolute;left:40px;top:290px;width:168px;border-radius:50%;border:4px solid #fff">
    <div style="position:absolute;left:870px;top:10px;width:460px;height:259px;background:url(${c}) center/cover"></div><img src="${f}" style="position:absolute;left:885px;top:200px;width:140px;border-radius:50%;border:4px solid #fff">`, { waitUntil: 'load' });
    await p.screenshot({ path: path.join(process.argv[2], 'previa-facebook.png') });
  }
  await b.close();
})();
