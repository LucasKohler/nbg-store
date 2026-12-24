const REDES = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' }

export async function montar(area, k) {
  const { criar, buscarJson, numero, ganho, data, sinal, tabela, filtros, camposDePeriodo, campo, formulario, lerInteiro, parametros, ir, recarregar } = k
  const { posts, serie } = await buscarJson(`/api/conteudo?${parametros}`)
  const metrica = ({ total, ganho: g }) => criar('span', {}, numero(total), g === null ? '' : criar('span', { class: `apagado ${sinal(g) ?? ''}` }, ` (${ganho(g)})`))
  area.append(
    criar('h1', {}, 'Conteúdo'),
    filtros(parametros, [...camposDePeriodo(), campo('Rede', 'rede', {}, { '': 'Todas', ...REDES })], ir),
    criar('p', { class: 'apagado' }, 'Total do post e, entre parênteses, quanto cresceu no período. Sem datas, mostra o mês atual.'),
    serie.length > 1 ? criar('section', {}, criar('h2', {}, 'Views ganhas por dia'), grafico(serie, k)) : '',
    posts.length ? tabela('Posts', [['Post'], ['Rede'], ['Views', true], ['Curtidas', true], ['Comentários', true], ['Compart.', true], ['Salvos', true], ['Alcance', true], ['Lido em']],
      posts.map((p) => [
        criar('a', { href: p.link, target: '_blank', rel: 'noopener noreferrer' }, p.titulo || 'Post sem título'), REDES[p.rede],
        ...['views', 'curtidas', 'comentarios', 'compartilhamentos', 'salvos', 'alcance'].map((m) => metrica(p.metricas[m])), data(p.lidoEm),
      ])) : criar('p', { class: 'aviso' }, 'Nenhum post lido ainda neste filtro.'),
    posts.length === 100 ? criar('p', { class: 'apagado' }, 'Mostrando os 100 posts que mais cresceram. Filtre por rede para ver outros.') : '',
    criar('section', { class: 'cartao' }, criar('h2', {}, 'Números do TikTok'),
      criar('p', { class: 'apagado' }, 'Uma vez por semana, copie os números do aplicativo. O mesmo link soma ao histórico do post.'),
      criar('p', {}, criar('a', { href: '#importar?envio=videos+tiktok' }, 'Enviar vários vídeos de uma vez')),
      formulario([
        campo('Link do vídeo', 'link', { type: 'url', placeholder: 'https://www.tiktok.com/@perfil/video/…' }),
        campo('Título (opcional)', 'titulo', { maxlength: 120 }), campo('Publicado em (opcional)', 'publicadoEm', { type: 'date' }),
        ...[['Views', 'views'], ['Curtidas', 'curtidas'], ['Comentários', 'comentarios'], ['Compartilhamentos', 'compartilhamentos']]
          .map(([rotulo, nome]) => campo(rotulo, nome, { inputmode: 'numeric' })),
      ], 'Gravar números', (d) => buscarJson('/api/conteudo/tiktok', {
        link: d.link, titulo: d.titulo, publicadoEm: d.publicadoEm || null, views: lerInteiro(d.views),
        // Vazio é "não informado"; texto que não é número o servidor recusa
        ...Object.fromEntries(['curtidas', 'comentarios', 'compartilhamentos'].map((m) => [m, d[m].trim() ? lerInteiro(d[m]) ?? '' : null])),
      }), recarregar)),
  )
}

function grafico(serie, { criar, data, ganho, numero }) {
  // Uma unidade do desenho fica perto de um pixel, para o texto não encolher no celular
  const [largura, altura, margem] = [innerWidth < 700 ? 340 : 1000, 200, 28]
  const valores = serie.map((p) => p.views)
  const [menor, maior] = [Math.min(0, ...valores), Math.max(1, ...valores)]
  const x = (i) => margem + (i * (largura - 2 * margem)) / (serie.length - 1)
  const y = (v) => altura - margem - ((v - menor) * (altura - 2 * margem)) / (maior - menor)
  const passo = (largura - 2 * margem) / (serie.length - 1)
  const resumo = `Views ganhas por dia, de ${data(serie[0].dia)} a ${data(serie.at(-1).dia)}. Maior dia: ${numero(Math.max(...valores))}.`
  return criar('div', { class: 'grafico' }, criar('svg', { viewBox: `0 0 ${largura} ${altura}`, role: 'img', 'aria-label': resumo },
    criar('line', { class: 'eixo', x1: margem, x2: largura - margem, y1: y(0), y2: y(0) }),
    criar('text', { x: margem, y: 16 }, `máx. ${numero(maior)}`),
    criar('path', { class: 'traco', d: serie.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.views)}`).join('') }),
    serie.map((p, i) => criar('g', {}, criar('title', {}, `${data(p.dia)}: ${ganho(p.views)} views`),
      criar('rect', { class: 'alvo', x: x(i) - passo / 2, y: 0, width: passo, height: altura }), criar('circle', { class: 'ponto', cx: x(i), cy: y(p.views), r: 4 }))),
    criar('text', { x: margem, y: altura - 6 }, data(serie[0].dia)),
    criar('text', { x: largura - margem, y: altura - 6, 'text-anchor': 'end' }, data(serie.at(-1).dia))))
}
