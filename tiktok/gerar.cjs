// Artes da loja no TikTok Shop. Uso: node tiktok/gerar.cjs
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), rec = f => 'data:image/webp;base64,' + fs.readFileSync(path.join(raiz, 'shopee/recortes', f)).toString('base64');
const recTT = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, 'loja/recorte-wolverine.webp')).toString('base64');
const gola = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(raiz, 'shopee/recortes/gola.jpg')).toString('base64');
const perfil = fs.readFileSync(path.join(raiz, 'design/instagram/perfil/perfil.svg'), 'utf8'), corte = perfil.indexOf('<g transform="translate(552 506)');
const raios = perfil.slice(0, corte) + '</svg>', logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="110 60 860 920">' + perfil.slice(corte);
// o painel do TikTok só aceita logotipo todo branco no cabeçalho
const corpo = 'M-46-92H44L63-74V-30L56-20L40-10V10L56 20L63 30V74L44 92H-46L-61 77V-77Z', gatilhos = 'M-58-74H-72L-84-62V-36L-72-24H-58ZM-58 24H-72L-84 36V62L-72 74H-58Z';
const branco = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-125 -125 250 250"><defs><mask id="m" maskUnits="userSpaceOnUse" x="-140" y="-140" width="280" height="280"><path d="${corpo}${gatilhos}" fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"/><path d="${corpo}" fill="none" stroke="#000" stroke-width="9"/><path d="M-61-70V-28M-61 28V70" stroke="#000" stroke-width="9"/><path d="M-10 26L10 26V38H22V58H10V70H-10V58H-22V38H-10Z" fill="#000"/><path d="M0-74L26-48L0-22L-26-48Z" fill="none" stroke="#000" stroke-width="12"/></mask></defs><g transform="rotate(45)"><path d="M-140-140H140V140H-140Z" fill="#fff" mask="url(#m)"/></g></svg>`;
const C = { tinta: '#140A17', papel: '#F7F4EE', laranja: '#FF6600', ciano: '#00B1CE', rosa: '#F0528F', vermelho: '#E0281E', amarelo: '#F5B800' };
const adesivo = [[5,0],[-5,0],[0,5],[0,-5],[4,4],[-4,4],[4,-4],[-4,-4]].map(([x, y]) => `drop-shadow(${x * .6}px ${y * .6}px 0 #fff)`).join(' ');
const peca = (f, x, y, w) => `<img src="${f ? rec(f) : recTT}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;filter:${adesivo}">`;
const card = (cor, corT, titulo, corpo) => [1200, 1200, `<div style="position:absolute;inset:0;background:${C.papel}"></div><div style="position:absolute;inset:0 0 auto;height:330px;background:${cor};clip-path:polygon(0 0,100% 0,100% 270px,0 100%)"></div><div class="t" style="position:absolute;left:70px;top:64px;color:${corT}">${titulo}</div><div style="position:absolute;left:70px;right:70px;top:365px;bottom:70px;display:flex;flex-direction:column;justify-content:center">${corpo}</div>`];
const tabela = (col, l) => `<table><tr><th>Tam.</th><th>Largura</th><th>Compr.</th><th>${col}</th></tr>${l.map(r => `<tr><td>${r[0]}</td>${r.slice(1).map(v => `<td>${v} cm</td>`).join('')}</tr>`).join('')}</table><p class="n">Medidas da peça esticada. Pode variar 2 cm.</p>`;
const lista = l => `<ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
const artes = {
  // no app só aparecem uns 235 px do topo, com o menu por cima: ali ficam só os raios; as peças vêm abaixo
  'loja/cabecalho.jpg': [780, 720, `<div style="position:absolute;left:-60px;top:-185px;width:900px;height:900px;transform:scale(1.7)">${raios}</div>${peca('kit-yusuke.webp', -290, 210, 620)}${peca('kit-cloud.webp', 340, 210, 620)}${peca('', 135, 350, 520)}`],
  'loja/logo.png': [860, 920, logo],
  'loja/logo-branco.png': [1000, 1000, branco],
  'descricao/medidas-samurai.jpg': card(C.rosa, C.tinta, 'Medidas<br>Regata Samurai', tabela('Cava', [['P', 50, 72, 28], ['M', 53, 75, 29], ['G', 56, 78, 30], ['GG', 59, 81, 31], ['G1', 63, 84, 32]])),
  'descricao/medidas-tradicional.jpg': card(C.vermelho, '#fff', 'Medidas<br>Tradicional', tabela('Manga', [['P', 50, 69, 20], ['M', 53, 72, 21], ['G', 56, 75, 22], ['GG', 59, 78, 23], ['G1', 63, 81, 24]])),
  'descricao/modelagens.jpg': [1200, 1200, `<div style="position:absolute;inset:0;background:${C.rosa}"></div><div style="position:absolute;inset:0;background:${C.vermelho};clip-path:polygon(54% 0,100% 0,100% 100%,46% 100%)"></div><div style="position:absolute;left:0;top:0;width:600px;height:920px;overflow:hidden">${peca('samurai-gojo.webp', -10, -14, 620)}</div><div style="position:absolute;left:600px;top:0;width:600px;height:920px;overflow:hidden">${peca('', -70, 90, 740)}</div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:300px;background:${C.papel}"></div><div class="m" style="left:60px"><b>Samurai</b>Regata sem manga,<br>corte amplo</div><div class="m" style="left:660px"><b>Tradicional</b>Manga curta,<br>caimento clássico</div>`],
  'descricao/material.jpg': [1200, 1200, `<div style="position:absolute;inset:0;background:${C.papel}"></div><div style="position:absolute;left:0;top:0;width:1200px;height:640px;overflow:hidden;clip-path:polygon(0 0,100% 0,100% 560px,0 100%)"><img src="${gola}" style="width:1200px"></div><div class="t" style="position:absolute;left:70px;top:670px;color:${C.tinta}">100% algodão</div><div style="position:absolute;left:70px;top:775px">${lista(['Gola em ribana com reforço', 'Do P ao G1', 'Confecção no Rio de Janeiro'])}</div>`],
  'descricao/cuidados.jpg': card(C.ciano, C.tinta, 'Cuide da<br>estampa', lista(['Lave do avesso, em água fria', 'Não use alvejante', 'Seque à sombra', 'Não passe ferro na estampa'])),
};
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
  for (const [nome, [W, H, corpo]] of Object.entries(artes)) {
    await p.setViewportSize({ width: W, height: H });
    await p.setContent(`<!doctype html><link href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@50..150,900&family=Hanken+Grotesk:wght@600;800&display=block" rel="stylesheet"><style>*{box-sizing:border-box}body{margin:0;overflow:hidden;position:relative;width:${W}px;height:${H}px;color:${C.tinta};font:600 58px/1.25 'Hanken Grotesk'}img{max-width:none}svg{width:100%;height:100%;display:block}.t{font:900 88px/.98 Anybody;font-stretch:115%;text-transform:uppercase}table{border-collapse:collapse;width:100%;text-align:center}th{font-weight:800;font-size:46px;padding-bottom:14px}td{border-top:4px solid ${C.tinta};padding:15px 0}td:first-child{font-weight:800;font-size:66px}.n{font-size:38px;margin:30px 0 0}ul{margin:0;padding:0;list-style:none}li{padding:12px 0 12px 62px;position:relative}li:before{content:'';position:absolute;left:0;top:34px;width:30px;height:30px;background:${C.laranja}}.m{position:absolute;bottom:50px;font-size:44px}.m b{display:block;font:900 56px/1.2 Anybody;font-stretch:115%;text-transform:uppercase}</style>${corpo}`, { waitUntil: 'networkidle' });
    if (!await p.evaluate(async () => { await Promise.all([document.fonts.load('900 50px Anybody'), document.fonts.load("600 40px 'Hanken Grotesk'")]); await document.fonts.ready; return document.fonts.check('900 50px Anybody'); })) throw new Error('fontes não carregaram');
    const out = path.join(__dirname, nome), png = nome.endsWith('png'); fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot(png ? { path: out, omitBackground: true } : { path: out, type: 'jpeg', quality: 92 }); console.log(nome, W + 'x' + H, Math.round(fs.statSync(out).size / 1024) + ' KB');
  }
  for (const c of ['camisetas-tradicionais', 'regatas-samurai', 'anime', 'jogos-de-luta']) fs.copyFileSync(path.join(raiz, 'shopee/banners/categorias', c + '.jpg'), path.join(__dirname, 'loja', 'colecao-' + c + '.jpg'));
  await b.close();
})();
