const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pasta = path.join(__dirname, '..', 'blocos');
const LIMITE = 50000; // campo "Código" do editor do Ipanema

function conferir(html) {
  assert.ok(html.length <= LIMITE, `${html.length} caracteres; o limite é ${LIMITE}`);
  assert.ok(!html.includes(';base64,'), 'imagem embutida; use a URL da loja');
  for (const [, atributos, js] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\btype=/i.test(atributos)) new vm.Script(js);
  }
}

test('a conferência recusa bloco inválido', () => {
  assert.throws(() => conferir('a'.repeat(LIMITE + 1)));
  assert.throws(() => conferir('<img src="data:image/webp;base64,AA==">'));
  assert.throws(() => conferir('<script>const = 1</script>'));
  conferir('<style>a{}</style><script>const a = 1</script>');
});

for (const arquivo of fs.readdirSync(pasta).filter((a) => a.endsWith('.html'))) {
  test(arquivo, () => conferir(fs.readFileSync(path.join(pasta, arquivo), 'utf8')));
}
