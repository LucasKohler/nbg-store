import { criar } from './base.js'

/** Desenho com uma área por dia: mouse, toque ou setas do teclado escolhem o dia, e a frase acima diz os números. */
function comDias({ rotulo, largura, altura, total, x, inicial, frase, desenho }) {
  const dica = criar('p', { class: 'dica' })
  const guia = criar('line', { class: 'guia', y1: 8, y2: altura - 24 })
  let atual = inicial
  const escolher = (i) => {
    atual = Math.max(0, Math.min(total - 1, i))
    guia.setAttribute('x1', x(atual))
    guia.setAttribute('x2', x(atual))
    dica.replaceChildren(...frase(atual))
  }
  escolher(inicial)
  const passo = total > 1 ? x(1) - x(0) : largura
  const svg = criar('svg', {
    viewBox: `0 0 ${largura} ${altura}`, role: 'img', 'aria-label': rotulo, tabindex: 0,
    onkeydown(e) { const lado = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (lado) { e.preventDefault(); escolher(atual + lado) } },
  }, desenho, guia, Array.from({ length: total }, (_, i) => criar('rect', {
    class: 'alvo', x: x(i) - passo / 2, y: 0, width: passo, height: altura, onpointerenter: () => escolher(i), onpointerdown: () => escolher(i),
  })))
  return criar('div', { class: 'grafico' }, dica, svg)
}

/** Número redondo logo acima do maior valor, para a escala. */
function teto(valor) {
  const base = 10 ** Math.floor(Math.log10(Math.max(1, valor)))
  return [1, 2, 2.5, 5, 10].map((n) => n * base).find((n) => n >= valor)
}
// Acima de 1504 pixels o desenho cresce com a tela, senão o texto é que cresceria
const larguraDe = (cheia) => (innerWidth < 700 ? 330 : Math.round((cheia ? 1080 : 620) * Math.max(1, (innerWidth - 296) / 1208)))

/**
 * Linhas por dia. `series`: [{ valores, classe }], a primeira é a principal.
 * `marcas` são os dias com ponto; `eixo` formata a escala; `frase(i)` devolve o texto do dia.
 */
export function linhas({ rotulo, dias, series, eixo, frase, marcas = [], cheia = false, altura = 230 }) {
  const largura = larguraDe(cheia)
  const [esquerda, direita, topo, base] = [58, 14, 12, altura - 26]
  const todos = series.flatMap((s) => s.valores).filter((v) => v !== null && v !== undefined)
  const maior = teto(Math.max(1, ...todos))
  const menor = Math.min(0, ...todos)
  const x = (i) => esquerda + (dias.length > 1 ? (i * (largura - esquerda - direita)) / (dias.length - 1) : 0)
  const y = (v) => base - ((v - menor) * (base - topo)) / (maior - menor)
  const traco = (valores) => valores.map((v, i) => (v === null || v === undefined || i >= dias.length ? '' : `${i && valores[i - 1] != null ? 'L' : 'M'}${x(i)} ${y(v)}`)).join('')
  const principal = series[0].valores
  const pico = principal.indexOf(Math.max(...principal.map((v) => v ?? 0)))
  const pontas = dias.length > 2 ? [0, Math.floor((dias.length - 1) / 2), dias.length - 1] : dias.map((_, i) => i)
  return comDias({
    rotulo, largura, altura, x, total: dias.length, inicial: pico < 0 ? dias.length - 1 : pico, frase,
    desenho: [
      [0, maior / 2, maior].map((v) => [criar('line', { class: 'eixo', x1: esquerda, x2: largura - direita, y1: y(v), y2: y(v) }), criar('text', { x: esquerda - 8, y: y(v) + 4, 'text-anchor': 'end' }, eixo(v))]).flat(),
      [...series].reverse().map((s) => criar('path', { class: `traco ${s.classe}`, d: traco(s.valores) })),
      // Dia sem dado não ganha ponto: no zero ele diria outra coisa
      (dias.length === 1 ? [0] : marcas).filter((i) => principal[i] !== null).map((i) => criar('circle', { class: `ponto ${series[0].classe}`, cx: x(i), cy: y(principal[i]), r: 4 })),
      pontas.map((i) => criar('text', { x: x(i), y: altura - 6, 'text-anchor': i === 0 && dias.length > 1 ? 'start' : i === dias.length - 1 && dias.length > 1 ? 'end' : 'middle' }, dias[i])),
    ].flat(),
  })
}

/** Colunas: [{ nome, valor, incompleta, parte }]. `parte` pinta de outra cor o pé da coluna. Valor nulo não vira zero. */
export function colunas({ rotulo, itens, eixo, frase, cheia = false, altura = 230 }) {
  const largura = larguraDe(cheia)
  const [esquerda, topo, base] = [58, 12, altura - 26]
  const valores = itens.map((i) => i.valor ?? 0)
  const maior = teto(Math.max(1, ...valores))
  const menor = Math.min(0, ...valores)
  const passo = (largura - esquerda - 8) / itens.length
  const x = (i) => esquerda + passo * (i + 0.5)
  const y = (v) => base - ((v - menor) * (base - topo)) / (maior - menor)
  const grossura = Math.min(28, passo * 0.6)
  const cada = Math.ceil(itens.length / (innerWidth < 700 ? 6 : 12))
  return comDias({
    rotulo, largura, altura, x, total: itens.length, inicial: valores.lastIndexOf(Math.max(...valores)), frase,
    desenho: [
      [0, maior / 2, maior].map((v) => [criar('line', { class: 'eixo', x1: esquerda, x2: largura - 8, y1: y(v), y2: y(v) }), criar('text', { x: esquerda - 8, y: y(v) + 4, 'text-anchor': 'end' }, eixo(v))]).flat(),
      itens.map(({ valor, incompleta }, i) => valor !== null && criar('rect', { class: `coluna ${incompleta ? 'incompleta' : ''} ${itens[i].parte === undefined ? '' : 'do-cliente'}`, x: x(i) - grossura / 2, width: grossura, y: Math.min(y(valor), y(0)), height: Math.abs(y(valor) - y(0)), rx: 2 })),
      itens.map(({ parte }, i) => parte > 0 && criar('rect', { class: 'coluna da-loja', x: x(i) - grossura / 2, width: grossura, y: y(parte), height: y(0) - y(parte), rx: 2 })),
      itens.map(({ nome }, i) => i % cada === 0 && criar('text', { x: x(i), y: altura - 6, 'text-anchor': 'middle' }, nome)),
    ].flat(),
  })
}

/** Peças por unidades vendidas e margem. Cada ponto é um link para a peça. */
export function dispersao({ rotulo, pontos }) {
  const [largura, altura] = [larguraDe(true), 270]
  const [esquerda, topo, base] = [46, 14, altura - 44]
  const maior = teto(Math.max(4, ...pontos.map((p) => p.x)))
  const alto = Math.max(0.6, ...pontos.map((p) => p.y))
  const menor = Math.min(0, ...pontos.map((p) => p.y))
  const x = (v) => esquerda + (v * (largura - esquerda - 20)) / maior
  const y = (v) => base - ((v - menor) * (base - topo)) / (alto - menor)
  const dica = criar('p', { class: 'dica' }, 'Passe o mouse ou toque num ponto para ver a peça.')
  return criar('div', { class: 'grafico' }, dica, criar('svg', { viewBox: `0 0 ${largura} ${altura}`, role: 'group', 'aria-label': rotulo },
    [0, 0.2, 0.4, 0.6].map((v) => [criar('line', { class: 'eixo', x1: esquerda, x2: largura - 20, y1: y(v), y2: y(v) }), criar('text', { x: esquerda - 8, y: y(v) + 4, 'text-anchor': 'end' }, `${v * 100}%`)]).flat(),
    [0, maior / 2, maior].filter(Number.isInteger).map((v) => criar('text', { x: x(v), y: base + 18, 'text-anchor': 'middle' }, v)),
    criar('text', { x: (esquerda + largura) / 2, y: altura - 6, 'text-anchor': 'middle' }, 'Unidades vendidas'),
    pontos.map((p) => {
      const contar = () => { dica.textContent = p.texto }
      const link = document.createElementNS('http://www.w3.org/2000/svg', 'a')
      link.setAttribute('href', p.href)
      link.setAttribute('aria-label', p.texto)
      link.addEventListener('pointerenter', contar)
      link.addEventListener('focus', contar)
      link.append(criar('circle', { class: 'alvo', cx: x(p.x), cy: y(p.y), r: 14 }), criar('circle', { class: `ponto ${p.classe ?? ''}`, cx: x(p.x), cy: y(p.y), r: 5 }))
      return link
    })))
}
