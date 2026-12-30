"""Gera a planilha de cadastro em massa do TikTok Shop a partir do modelo oficial.
Uso: python tiktok/planilha.py <modelo.xlsx> <saida.xlsx> [--texto] [SKU ...]   (links das fotos em tiktok/links.json)"""
import sys, os, re, json, zipfile
from html import escape
A = os.path.dirname(os.path.abspath(__file__)); args = [a for a in sys.argv[1:] if a != '--texto']; texto = '--texto' in sys.argv
modelo, saida, skus = args[0], args[1], set(args[2:])
L = json.load(open(os.path.join(A, 'links.json'), encoding='utf8')); link = lambda n: f'https://p16-oec-sg.ibyteimg.com/tos-alisg-i-aphluv4xwc-sg/{L[n]}~tplv-aphluv4xwc-origin-jpeg.jpeg'
CAT = {'Samurai': 'Peças masculinas para parte superior/Camisetas Regatas', 'Tradicional': 'Peças masculinas para parte superior/Camisetas'}
def html(d, tipo):
    out, lista = [], []
    def fecha():
        if lista: out.append('<ul>' + ''.join(f'<li>{escape(x)}</li>' for x in lista) + '</ul>'); lista.clear()
    for l in d.split('\n'):
        l = l.strip()
        if not l: continue
        if l.startswith('- ') or re.match(r'(P|M|G|GG|G1): ', l): lista.append(l.removeprefix('- ')); continue
        fecha(); out.append(f'<p><strong>{escape(l)}</strong></p>' if l.upper() == l or l.startswith('TABELA DE MEDIDAS') else f'<p>{escape(l)}</p>')
    fecha(); return ''.join(out) + ''.join(f'<p><img src="{link("desc-" + n + ".jpg")}"></p>' for n in ('medidas-' + tipo.lower(), 'modelagens', 'material', 'cuidados'))
linhas, n = [], 0
for p in json.load(open(os.path.join(A, 'catalogo.json'), encoding='utf8')):
    if skus and p['sku'] not in skus: continue
    n += 1; f = [link(f"{p['sku']}-{x}") for x in p['fotos']]; d = p['descricao'].replace('Cores: Preto, Branco', 'Cor: Preto').replace('Cores: Preto', 'Cor: Preto')
    for v in p['variacoes']:
        if v['cor'] != 'Preto': continue  # só há foto da peça preta
        c = dict(A=CAT[p['tipo']], B='Sem marca', C=p['titulo'], D=d if texto else html(d, p['tipo']), P='Cor', Q=f"Preto, estampa {'nas costas' if v['local'] == 'Costas' else 'na frente'}", S='Tamanho', T=v['tamanho'], W=300, X=24, Y=16, Z=4, AB=float(p['preco']), AC=10000, AD=v['sku'], AH=link(f"desc-medidas-{p['tipo'].lower()}.jpg"))
        c.update(zip('EFGHIJKLM', f))
        if len(f) == 4: c['R'] = f[0] if v['local'] == 'Costas' else f[2]  # nas peças com 4 fotos, 01 = estampa grande nas costas e 03 = na frente
        linhas.append(c)
ordem = lambda k: (len(k), k)
xml = ''.join(f'<row r="{i}">' + ''.join(f'<c r="{k}{i}"><v>{c[k]}</v></c>' if isinstance(c[k], (int, float)) else f'<c r="{k}{i}" t="inlineStr"><is><t xml:space="preserve">{escape(c[k], quote=False)}</t></is></c>' for k in sorted(c, key=ordem)) + '</row>' for i, c in enumerate(linhas, 7))
with zipfile.ZipFile(modelo) as z, zipfile.ZipFile(saida, 'w', zipfile.ZIP_DEFLATED) as o:
    for i in z.namelist():
        b = z.read(i)
        if i == 'xl/worksheets/sheet1.xml':
            s = b.decode('utf8'); a = s.index('<row r="7"'); e = s.index('</sheetData>'); s = s[:a] + xml + s[e:]; b = re.sub(r'<dimension ref="[^"]*"', f'<dimension ref="A1:AH{6 + len(linhas)}"', s).encode('utf8')
        o.writestr(i, b)
print(n, 'peças', len(linhas), 'variações', os.path.getsize(saida) // 1024, 'KB', '| maior descrição', max(len(c['D']) for c in linhas))
