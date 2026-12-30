"""Catálogo do TikTok Shop: só peças com foto limpa em tiktok/fotos. Uso: python tiktok/catalogo.py <pasta com x.py> <nbg-marketplaces>"""
import sys, os, re, json, csv, collections
sys.path.insert(0, sys.argv[1]); sys.stdout.reconfigure(encoding='utf8')
from x import load
A = os.path.dirname(os.path.abspath(__file__)); w = load(os.path.join(sys.argv[2], 'nbg-catalogo-shopee-tiktok.xlsx'))
PROIBIDO = re.compile(r'naruto|one piece|dragon ball|oversized|https?:|www\.|@|whats|\.com', re.I)
PRECO = {'Tradicional': '99.90', 'Samurai': '109.90'}
pecas = {p['A']: p for p in w['Peças'][1:]}; shopee = {p['A']: p for p in w['Shopee'][1:]}
vs = collections.defaultdict(list)
for v in w['Variações'][1:]: vs[v['B']].append(v)
prod, linhas, fora = [], [], []
for sku, p in pecas.items():
    d = os.path.join(A, 'fotos', sku); fotos = sorted(f for f in os.listdir(d) if f.endswith('.jpg')) if os.path.isdir(d) else []
    s = shopee.get(sku)
    if not s or not fotos: fora.append((sku, 'sem foto limpa em fundo branco' if s else 'fora do catálogo da Shopee')); continue
    titulo, desc = s['C'].strip(), s['E'].strip()
    r = dict(sku=sku, tipo=p['B'], titulo=titulo, descricao=desc, preco=PRECO[p['B']], cores=p['I'], local=p['J'], fotos=fotos)
    r['alertas'] = [m for m, c in (('título fora de 25-80', not 25 <= len(titulo) <= 80), ('descrição < 500', len(desc) < 500), ('termo proibido', bool(PROIBIDO.search(titulo + desc))), ('menos de 3 fotos', len(fotos) < 3)) if c]
    prod.append(r); r['variacoes'] = [dict(sku=v['A'], tamanho=v['D'], cor=v['E'], local=v.get('F'), disponivel=v.get('M')) for v in vs[sku] if v['D'] in ('P', 'M', 'G', 'GG', 'G1')]; linhas += [(sku, v) for v in vs[sku]]
json.dump(prod, open(os.path.join(A, 'catalogo.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
with open(os.path.join(A, 'fora.csv'), 'w', encoding='utf-8-sig', newline='') as f: csv.writer(f, delimiter=';').writerows([('SKU', 'Motivo')] + fora)
print(len(prod), collections.Counter(r['tipo'] for r in prod), 'fora', len(fora), collections.Counter(m for _, m in fora)); print(collections.Counter(a for r in prod for a in r['alertas']))
print(collections.Counter((r['tipo'], r['cores'], r['local']) for r in prod)); print([r['titulo'] for r in prod][::9]); print([(r['titulo'],r['alertas']) for r in prod if 'termo proibido' in r['alertas'] or 'título fora de 25-80' in r['alertas']][:8])
print(w['Variações'][0], [l[1] for l in linhas[:2]], len(linhas)); print(collections.Counter(len(r['variacoes']) for r in prod), collections.Counter(v['disponivel'] for r in prod for v in r['variacoes']))
