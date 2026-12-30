// Gera todas as artes da Shopee. Uso: node shopee/gerar.cjs [filtro]
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path');
const uri = f => `data:image/${f.endsWith('jpg') ? 'jpeg' : 'webp'};base64,` + fs.readFileSync(path.join(__dirname, 'recortes', f)).toString('base64');
const C = { tinta: '#140A17', roxo: '#2A0F2C', papel: '#F7F4EE', laranja: '#FF6600', ciano: '#00B1CE', amarelo: '#F5B800', rosa: '#F0528F', vermelho: '#E0281E', violeta: '#7A35D8', verde: '#08775A', azul: '#1766C2' };

const img = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;${extra}">`;
// texto que ocupa exatamente a largura pedida (ajustado no navegador)
const enche = (t, x, y, w, h, cor) => `<div class="enche" data-w="${w}" data-h="${h}" style="left:${x}px;top:${y}px;color:${cor}">${t}</div>`;
const degrau = 'clip-path:polygon(0 12px,12px 12px,12px 0,calc(100% - 12px) 0,calc(100% - 12px) 12px,100% 12px,100% calc(100% - 12px),calc(100% - 12px) calc(100% - 12px),calc(100% - 12px) 100%,12px 100%,12px calc(100% - 12px),0 calc(100% - 12px))';
const botao = (t, fs) => `<span style="display:inline-block;white-space:nowrap;background:${C.laranja};color:${C.tinta};font:800 ${fs}px/1 'Hanken Grotesk';padding:${fs * .55}px ${fs * .9}px;${degrau}">${t}</span>`;

// Banner principal: cor cheia, nome gigante, peça na frente e bloco de compra em papel
const heroApp = ({ cor, nome, corNome, pecas, titulo, preco, linha, cta }) => [1200, 1200, `
  <div style="position:absolute;inset:0;background:${cor}"></div>${enche(nome, 40, 40, 1120, 330, corNome)}${pecas}
  <div style="position:absolute;left:0;bottom:0;width:1200px;height:330px;background:${C.papel};clip-path:polygon(0 0,1200px 64px,1200px 100%,0 100%)"></div>
  <div style="position:absolute;left:56px;bottom:44px;width:1088px;display:flex;justify-content:space-between;align-items:flex-end;color:${C.tinta}">
   <div><div class="t" style="font-size:50px;white-space:nowrap">${titulo}</div><div style="font:600 38px/1.2 'Hanken Grotesk';margin-top:12px">${linha}</div><div style="font:800 92px/1 'Hanken Grotesk';margin-top:10px;letter-spacing:-2px">${preco}</div></div>
   ${botao(cta, 44)}</div>`];
const heroPc = ({ cor, nome, corNome, pecas, titulo, preco, linha, cta }) => [2000, 1000, `
  <div style="position:absolute;inset:0;background:${cor}"></div>${enche(nome, 930, 60, 1020, 380, corNome)}${pecas}
  <div style="position:absolute;left:0;top:0;width:900px;height:1000px;background:${C.papel};clip-path:polygon(0 0,100% 0,688px 100%,0 100%)"></div>
  <div style="position:absolute;left:110px;top:0;height:1000px;width:640px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;color:${C.tinta}">
   <div class="t" style="font-size:78px">${titulo}</div><div style="font:600 44px/1.25 'Hanken Grotesk';margin-top:26px">${linha}</div>
   <div style="font:800 136px/1 'Hanken Grotesk';margin:34px 0 44px;letter-spacing:-4px">${preco}</div>${botao(cta, 52)}</div>`];

// Fatias diagonais: cada fatia é [cor, arquivo, x, y, largura] dentro da própria fatia
const fatias = (W, H, lista, inc, op = '') => lista.map(([cor, f, x, y, w], i) => { const l = W / lista.length, a = i * l, k = inc / 2, e0 = i ? a + k : 0, e1 = i ? a - k : 0, u = i === lista.length - 1, d0 = u ? W : a + l + k, d1 = u ? W : a + l - k;
  return `<div style="position:absolute;inset:0;background:${cor};clip-path:polygon(${e0}px 0,${d0 + 1}px 0,${d1 + 1}px ${H}px,${e1}px ${H}px)">${img(f, a + x, y, w)}</div>`; }).join('') + op;

const tile = (cor, f, x, y, w, l, t, W, H, rot, fsz) => `<div style="position:absolute;left:${l}px;top:${t}px;width:${W}px;height:${H}px;overflow:hidden;background:${cor}">${img(f, x, y, w)}${rot ? `<div style="position:absolute;left:0;right:0;bottom:0;background:${C.tinta};color:#fff;padding:${fsz * .42}px ${fsz * .55}px" class="t"><span style="font-size:${fsz}px">${rot}</span></div>` : ''}</div>`;

const faixa = (W, H, { titulo, linha, cor, lista, fsz }) => [W, H, `<div style="position:absolute;inset:0;background:${C.tinta}"></div>
  <div style="position:absolute;left:${W * .5}px;top:0;width:${W * .5}px;height:${H}px;overflow:hidden">${fatias(W * .5, H, lista, H * .22)}</div>
  <div style="position:absolute;left:0;top:0;width:${W * .5 + H * .22}px;height:${H}px;background:${cor};clip-path:polygon(0 0,100% 0,calc(100% - ${H * .22}px) 100%,0 100%)"></div>
  <div style="position:absolute;left:${W * .045}px;top:0;height:${H}px;width:${W * .47}px;display:flex;flex-direction:column;justify-content:center;color:${cor === C.vermelho ? '#fff' : C.tinta}"><div class="t" style="font-size:${fsz}px">${titulo}</div><div style="font:700 ${fsz * .62}px/1.2 'Hanken Grotesk';margin-top:${fsz * .22}px">${linha}</div></div>`];

const T = 'tradicional-', S = 'samurai-', K = 'kit-';
const D = {
  trad: { cor: C.vermelho, corNome: C.papel, nome: 'TRADICIONAL', titulo: 'Camiseta tradicional', linha: '100% algodão, do P ao G1', preco: 'R$ 99,90', cta: 'Ver camisetas' },
  sam: { cor: C.rosa, corNome: C.papel, nome: 'SAMURAI', titulo: 'Regata Samurai', linha: 'Corte amplo, do P ao G1', preco: 'R$ 119,90', cta: 'Ver regatas' },
  kit: { cor: C.ciano, corNome: C.papel, nome: 'KIT 2', titulo: 'Kit 2 camisetas', linha: 'Economize R$ 9,90 no par', preco: 'R$ 189,90', cta: 'Escolher dupla' },
};
const uni = [['Anime', C.rosa, S + 'gojo.webp'], ['Jogos de luta', C.amarelo, S + 'ryu.webp'], ['Heróis', C.ciano, T + 'wolverine.webp'], ['RPG e games', C.laranja, K + 'cloud.webp']];
// enquadra o peito da peça dentro de um quadro de lado W
const quadro = (f, W, H) => f[0] === 's' ? [-W * .02, -H * .02, W * 1.02] : f[0] === 't' ? [-W * .03, 0, W * 1.1] : [-W * .72, -W * .5, W * 1.72];

// fundo do componente "Produto por categoria": título claro em cima, cor da linha atrás dos produtos
const fundo = cor => [1200, 1155, `<div style="position:absolute;inset:0;background:${C.tinta}"></div><div style="position:absolute;inset:0;background:${cor};clip-path:polygon(0 440px,100% 340px,100% 100%,0 100%)"></div>`];

const artes = {
  'app/01-capa-da-loja': () => [1200, 518, fatias(1200, 518, [[C.violeta, S + 'iori-yagami.webp', -95, -35, 435], [C.verde, S + 'terry-bogard.webp', -95, -35, 435], [C.azul, S + 'raiden.webp', -95, -35, 435], [C.vermelho, S + 'ryu.webp', -95, -35, 435], ['#8a1f58', S + 'akaza.webp', -95, -35, 435]], 110, `<div style="position:absolute;inset:0;background:${C.tinta};opacity:.3"></div>`)],
  'app/02-carrossel-1-kit': () => heroApp({ ...D.kit, pecas: img(K + 'kurama.webp', 340, 20, 870) + img(K + 'yusuke.webp', -245, 60, 870) }),
  'app/02-carrossel-2-samurai': () => heroApp({ ...D.sam, pecas: img(S + 'akaza.webp', 150, 0, 900) }),
  'app/02-carrossel-3-tradicional': () => heroApp({ ...D.trad, pecas: img(T + 'gambit.webp', 150, 190, 900) }),
  'app/03-escolha-seu-universo': () => [1200, 1200, uni.map(([n, c, f], i) => tile(c, f, ...quadro(f, 600, 600), (i % 2) * 600, (i >> 1) * 600, 600, 600, n, 50)).join('')],
  'app/04-faixa-samurai': () => faixa(1200, 400, { titulo: 'Regatas<br>Samurai', linha: 'R$ 119,90', cor: C.rosa, fsz: 74, lista: [[C.violeta, S + 'iori-yagami.webp', -75, -75, 440], [C.verde, S + 'terry-bogard.webp', -75, -75, 440]] }),
  'app/05-faixa-tradicional': () => faixa(1200, 400, { titulo: 'Camisetas<br>tradicionais', linha: 'R$ 99,90', cor: C.vermelho, fsz: 58, lista: [[C.amarelo, T + 'vampira.webp', -60, -100, 440], [C.violeta, T + 'ciclope.webp', -60, -100, 440]] }),
  'app/06-qualidade': () => [1200, 920, `<div style="position:absolute;inset:0;background:${C.papel}"></div><div style="position:absolute;left:0;top:0;width:1200px;height:500px;overflow:hidden;clip-path:polygon(0 0,100% 0,100% 420px,0 100%)">${img('gola.jpg', -190, -330, 1580)}</div>
    <div style="position:absolute;left:56px;top:548px;width:1088px;color:${C.tinta}"><div class="t" style="font-size:62px">Feita para você</div><div style="font:600 42px/1.3 'Hanken Grotesk';margin-top:26px">100% algodão<br>Do P ao G1, com as medidas no anúncio<br>Produzida sob encomenda no Rio de Janeiro<br>Veja o prazo de envio antes de comprar</div></div>`],
  'app/07-fundo-samurai': () => fundo(C.rosa),
  'app/08-fundo-tradicional': () => fundo(C.vermelho),
  'pc/02-carrossel-1-kit': () => heroPc({ ...D.kit, pecas: img(K + 'kurama.webp', 1140, 110, 860) + img(K + 'yusuke.webp', 565, 170, 860) }),
  'pc/02-carrossel-2-samurai': () => heroPc({ ...D.sam, pecas: img(S + 'akaza.webp', 990, 0, 900) }),
  'pc/02-carrossel-3-tradicional': () => heroPc({ ...D.trad, pecas: img(T + 'gambit.webp', 910, 210, 1010) }),
  'pc/03-escolha-seu-universo': () => [1200, 400, uni.map(([n, c, f], i) => tile(c, f, ...quadro(f, 300, 300), i * 300, 0, 300, 400, n === 'Jogos de luta' ? 'Luta' : n, 27)).join('')],
  'pc/04-faixa-samurai': () => faixa(1200, 240, { titulo: 'Regatas Samurai', linha: 'R$ 119,90', cor: C.rosa, fsz: 50, lista: [[C.violeta, S + 'iori-yagami.webp', -45, -50, 300], [C.verde, S + 'terry-bogard.webp', -45, -50, 300], [C.azul, S + 'raiden.webp', -45, -50, 300]] }),
  'pc/05-faixa-tradicional': () => faixa(1200, 240, { titulo: 'Camisetas tradicionais', linha: 'R$ 99,90', cor: C.vermelho, fsz: 40, lista: [[C.amarelo, T + 'vampira.webp', -30, -60, 290], [C.violeta, T + 'ciclope.webp', -30, -60, 290], [C.ciano, T + 'noturno.webp', -30, -60, 290]] }),
  'pc/06-qualidade': () => [1200, 400, `<div style="position:absolute;inset:0;background:${C.papel}"></div><div style="position:absolute;left:0;top:0;width:560px;height:400px;overflow:hidden;clip-path:polygon(0 0,100% 0,472px 100%,0 100%)">${img('gola.jpg', -110, -170, 800)}</div>
    <div style="position:absolute;left:600px;top:0;height:400px;width:570px;display:flex;flex-direction:column;justify-content:center;color:${C.tinta}"><div class="t" style="font-size:42px">Feita para você</div><div style="font:600 25px/1.4 'Hanken Grotesk';margin-top:18px">100% algodão<br>Do P ao G1, com as medidas no anúncio<br>Produzida sob encomenda no Rio de Janeiro<br>Veja o prazo de envio antes de comprar</div></div>`],
};
for (const [n, c, f] of [['camisetas-tradicionais', C.vermelho, T + 'gambit.webp'], ['regatas-samurai', C.rosa, S + 'akaza.webp'], ['kits', C.ciano, K + 'yusuke.webp'], ['anime', C.violeta, S + 'gojo.webp'], ['jogos-de-luta', C.amarelo, S + 'ryu.webp'], ['herois', C.ciano, T + 'wolverine.webp'], ['rpg-e-games', C.laranja, K + 'cloud.webp']])
  artes['categorias/' + n] = () => [1000, 1000, tile(c, f, ...quadro(f, 1000, 1000), 0, 0, 1000, 1000)];

(async () => {
  const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
  for (const [nome, fn] of Object.entries(artes)) {
    if (process.argv[2] && !nome.includes(process.argv[2])) continue;
    const [W, H, corpo] = fn(); await p.setViewportSize({ width: W, height: H });
    await p.setContent(`<!doctype html><link href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@50..150,800..900&family=Hanken+Grotesk:wght@600;700;800&display=block" rel="stylesheet"><style>*{box-sizing:border-box}body{margin:0;position:relative;overflow:hidden;width:${W}px;height:${H}px}img{max-width:none}.t{font-family:Anybody;font-weight:900;font-stretch:115%;line-height:.98;text-transform:uppercase}.enche{position:absolute;font:900 200px/1 Anybody;white-space:nowrap;transform-origin:0 0}</style>${corpo}`, { waitUntil: 'networkidle' });
    const fontes = await p.evaluate(async () => {
      await Promise.all(['900 50px Anybody', "600 40px 'Hanken Grotesk'", "800 40px 'Hanken Grotesk'"].map(f => document.fonts.load(f))); await document.fonts.ready;
      for (const e of document.querySelectorAll('.enche')) { const w = +e.dataset.w, h = +e.dataset.h; e.style.fontSize = h / .72 + 'px'; let m = 50; for (let s = 50; s <= 150; s++) { e.style.fontStretch = s + '%'; if (e.offsetWidth <= w) m = s; } e.style.fontStretch = m + '%'; const k = w / e.offsetWidth; e.style.fontSize = h / .72 * Math.min(k, 1.25) + 'px'; e.style.lineHeight = .72; }
      return document.fonts.check('900 50px Anybody') && document.fonts.check("800 40px 'Hanken Grotesk'");
    });
    if (!fontes) throw new Error('fontes não carregaram: ' + nome);
    const out = path.join(__dirname, 'banners', nome + '.jpg'); fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, type: 'jpeg', quality: 92 });
    console.log(nome, `${W}x${H}`, Math.round(fs.statSync(out).size / 1024) + ' KB');
  }
  await b.close();
})();
