const CAMINHOS = {
  'Organic Search': 'Busca (Google e outros)', 'Paid Search': 'Anúncio na busca', 'Organic Social': 'Redes sociais', 'Paid Social': 'Anúncio em rede social', Direct: 'Direto, sem origem', Referral: 'Link em outro site',
  Email: 'E-mail', 'Organic Shopping': 'Google Shopping', 'Paid Shopping': 'Anúncio no Shopping', 'Organic Video': 'Vídeo', 'Paid Video': 'Anúncio em vídeo', 'Paid Other': 'Outro anúncio', Display: 'Anúncio em banner',
  'Cross-network': 'Anúncio do Google em várias redes', 'AI Assistant': 'Assistente de IA', Unassigned: 'Não identificado',
}
const SEM_NOME = { '(not set)': 'Não identificado', '': 'Não identificado' }
const ORIGENS = { ...SEM_NOME, '(direct)': 'Direto, sem origem', ig: 'ig (Instagram)', fb: 'fb (Facebook)' }
const APARELHOS = { ...SEM_NOME, mobile: 'Celular', desktop: 'Computador', tablet: 'Tablet', 'smart tv': 'TV' }
const RETORNO = { ...SEM_NOME, new: 'Primeira visita', returning: 'Já tinha visitado' }
const PAGINAS = { ...SEM_NOME, '/': 'Página inicial' }
const simples = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const tempo = (segundos) => (segundos < 60 ? `${Math.round(segundos)} s` : `${Math.floor(Math.round(segundos) / 60)} min ${Math.round(segundos) % 60} s`)

// O Google limita as consultas por hora: voltar à tela em até 10 minutos usa a mesma resposta
const VALE = 10 * 60_000
const guardadas = new Map()
function buscar(buscarJson, consulta) {
  const guardada = guardadas.get(consulta)
  if (guardada && Date.now() - guardada.em < VALE) return guardada.resposta
  const resposta = buscarJson(`/api/visitas?${consulta}`).catch(() => ({ estado: 'falhou' })).then((v) => { if (v.estado !== 'ok') guardadas.delete(consulta); return v })
  guardadas.set(consulta, { em: Date.now(), resposta })
  return resposta
}

/** Tudo do Google Analytics, lido na hora. O valor das compras vem dos pedidos do painel. */
export async function montar(area, k) {
  const { criar, por, parametros, ir, cabecalho, filtroDePeriodo, cartao, vazio, buscarJson } = k
  const comparado = criar('span')
  const grade = criar('div', { class: 'grade' }, cartao('Visitas do site', { classe: 'c12' }, vazio('Buscando no Google Analytics. Um ano inteiro pode levar uns 20 segundos.')))
  const doGoogle = criar('div', { class: 'grade' })
  por(area, cabecalho('Analytics', filtroDePeriodo(parametros, ir, { canal: false, anterior: comparado })), grade, doGoogle)
  // O Google demora: a tela abre antes, com o filtro já valendo
  const consulta = new URLSearchParams([...parametros].filter(([chave]) => chave === 'de' || chave === 'ate'))
  buscar(buscarJson, String(consulta)).then((v) => mostrar(v, grade, comparado, k))
  buscarJson(`/api/buscas?${consulta}`).catch(() => ({ estado: 'falhou' })).then((b) => por(doGoogle, mostrarBuscas(b, k)))
}

/** Vem de outro serviço do Google: se ele falhar, o resto da tela continua. */
function mostrarBuscas(b, { criar, cartao, vazio, tabela, margem, numero, plural, data }) {
  const quadro = (...partes) => cartao('Buscas no Google que mostram o site', { classe: 'c12', lado: 'só a busca normal, sem anúncio' }, ...partes)
  if (b.estado === 'sem_acesso') return quadro(vazio('Falta conectar o Google Search Console.'))
  if (b.estado !== 'ok') return quadro(vazio('O Google Search Console não respondeu agora. Recarregue daqui a pouco.'))
  if (!b.total) return quadro(vazio('O Google ainda não tem dado deste período. Ele leva de 2 a 3 dias para fechar um dia.'))
  const posicao = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const lista = (legenda, titulo, linhas, nome) => tabela(legenda, [[titulo], ['Cliques', true], ['Apareceu', true], ['Cliques por aparição', true], ['Posição média', true]],
    linhas.map((l) => [criar('span', { class: 'quebra' }, nome(l.nome)), numero(l.cliques), numero(l.vezes), margem(l.vezes ? l.cliques / l.vezes : null), posicao(l.posicao)]))
  const endereco = (texto) => { try { const { pathname } = new URL(texto); return PAGINAS[pathname] ?? decodeURI(pathname) } catch { return texto } }
  return quadro(
    criar('div', { class: 'linha-valor' }, criar('p', { class: 'kpi' }, numero(b.total.cliques)), criar('p', {}, `${b.total.cliques === 1 ? 'clique' : 'cliques'}, em ${plural(b.total.vezes, 'aparição', 'aparições')}, na posição média ${posicao(b.total.posicao)}`)),
    b.buscas.length > 0 && lista('Buscas no Google', 'Busca', b.buscas, (n) => n),
    b.paginas.length > 0 && criar('details', {}, criar('summary', {}, 'Ver por página'), lista('Páginas que aparecem no Google', 'Página', b.paginas, endereco)),
    criar('p', { class: 'apagado' }, `${b.ate ? `Dados até ${data(b.ate)}. ` : ''}O Google leva de 2 a 3 dias para fechar um dia e esconde as buscas muito raras. A lista mostra até 30, e por isso pode somar menos que o total.`))
}

function mostrar(v, grade, comparado, { criar, por, comparacao, cartao, vazio, variacao, barras, colunas, tabela, faltaConectar, dinheiro, margem, numero, plural, diaCurto, ESTADOS }) {
  const tela = (anterior, ...quadros) => {
    comparado.textContent = anterior ?? ''
    grade.replaceChildren()
    por(grade, ...quadros)
  }
  const so = (texto) => tela(undefined, cartao('Visitas do site', { classe: 'c12' }, vazio(texto)))
  if (v.estado === 'desligado') return tela(undefined, faltaConectar([['Visitas, origem e caminho até a compra', 'Precisa ligar o Google Analytics da loja.']]))
  if (v.estado !== 'ok') return so('O Google Analytics não respondeu agora. As outras telas não dependem dele. Recarregue daqui a pouco.')
  if (!v.geral.visitas) return so('O Google Analytics não tem visita neste período.')

  const { geral, antes } = v
  const porVisita = (n, total) => (total ? n / total : null)
  const nomeDe = (nomes, nome) => (Object.hasOwn(nomes, nome) ? nomes[nome] : nome)
  const estado = (nome) => Object.values(ESTADOS).find((e) => simples(e) === simples(nome.replace(/^State of /, ''))) ?? (nome === 'Federal District' ? ESTADOS.DF : nomeDe(SEM_NOME, nome))
  const kpi = (nome, texto, agora, passado, formatar) => criar('section', { class: 'cartao kpi-cartao c4' }, criar('h2', {}, nome),
    criar('div', { class: 'linha-valor' }, criar('p', { class: 'kpi' }, texto), variacao(agora, passado)), passado !== undefined && criar('p', { class: 'apagado' }, `antes: ${formatar(passado)}`))
  /** Visitas e compras de cada linha, com o valor quando ele existe. */
  const quadro = (legenda, titulo, lista, nome) => (lista.length ? tabela(legenda, [[titulo], ['Visitas', true], ['Compras', true], ['Compras por visita', true], ...('valor' in lista[0] ? [['Valor', true]] : [])],
    lista.map((l) => [criar('span', { class: 'quebra' }, nome(l.nome)), numero(l.visitas), numero(l.compras), margem(porVisita(l.compras, l.visitas)), ...('valor' in l ? [dinheiro(l.valor)] : [])])) : vazio('Nada neste período.'))
  const fatias = (lista, nomes) => barras(lista.map((l) => [nomeDe(nomes, l.nome), `${numero(l.visitas)} · ${plural(l.compras, 'compra', 'compras')}`, l.visitas]))

  const pico = v.horas.indexOf(Math.max(...v.horas))

  tela(comparacao(v.anterior),
    kpi('No site agora', v.agora === null ? 'sem dado' : numero(v.agora), null, undefined),
    kpi('Visitas', numero(geral.visitas), geral.visitas, antes.visitas, numero),
    kpi('Visitantes', numero(geral.visitantes), geral.visitantes, antes.visitantes, numero),
    kpi('Compras por visita', margem(porVisita(geral.compras, geral.visitas)), porVisita(geral.compras, geral.visitas), porVisita(antes.compras, antes.visitas), margem),
    kpi('Tempo de uso por visita', tempo(geral.segundos), geral.segundos, antes.segundos, tempo),
    kpi('Páginas por visita', (geral.vistas / geral.visitas).toLocaleString('pt-BR', { maximumFractionDigits: 1 }), geral.vistas / geral.visitas, porVisita(antes.vistas, antes.visitas), (n) => (n === null ? 'sem dado' : n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }))),
    v.dias.length > 1 && cartao('Visitas por dia', { classe: 'c12' }, colunas({
      rotulo: 'Visitas por dia. Use as setas para trocar de dia.', cheia: true, eixo: (n) => numero(Math.round(n)), itens: v.dias.map((d) => ({ nome: diaCurto(d.dia), valor: d.visitas })),
      frase: (i) => [criar('strong', {}, diaCurto(v.dias[i].dia)), plural(v.dias[i].visitas, 'visita', 'visitas')],
    })),
    cartao('Da visita à compra', { lado: '% das visitas' }, barras([['Visitaram o site', geral.visitas], ['Puseram na sacola', v.etapas.sacola], ['Foram para o pagamento', v.etapas.pagamento], ['Compraram', v.etapas.compra]]
      .map(([nome, n]) => [nome, `${numero(n)} · ${margem(n / geral.visitas)}`, n])),
      criar('p', { class: 'apagado' }, 'Cada linha conta as visitas em que aquilo aconteceu. Quem volta outro dia para comprar conta como outra visita. O Analytics não enxerga quem usa bloqueador, e por isso as compras daqui podem ser menos que os pedidos do painel.')),
    cartao('Horário das visitas', { lado: `mais forte às ${pico}h` }, colunas({
      rotulo: 'Visitas por hora do dia. Use as setas para trocar de hora.', eixo: (n) => numero(Math.round(n)), itens: v.horas.map((n, h) => ({ nome: `${h}h`, valor: n })),
      frase: (h) => [criar('strong', {}, `${h}h às ${h + 1}h`), plural(v.horas[h], 'visita', 'visitas')],
    })),
    cartao('De onde vêm as visitas', { classe: 'c12', lado: 'valor dos pedidos pagos no painel' }, quadro('Visitas por caminho', 'Caminho', v.canais, (n) => nomeDe(CAMINHOS, n)),
      v.semPedido > 0 && criar('p', { class: 'apagado' }, `${plural(v.semPedido, 'compra do Analytics ficou', 'compras do Analytics ficaram')} sem valor, porque nenhum pedido do painel combina com ${v.semPedido === 1 ? 'ela' : 'elas'}.`),
      criar('details', {}, criar('summary', {}, 'Ver por site ou rede'), quadro('Visitas por site ou rede', 'Site ou rede', v.origens, (n) => nomeDe(ORIGENS, n)))),
    cartao('Campanhas', { classe: 'c12', lado: 'anúncios e links marcados' }, quadro('Visitas por campanha', 'Campanha', v.campanhas, (n) => n)),
    cartao('Páginas mais vistas', { classe: 'c12' }, v.paginas.length ? tabela('Páginas mais vistas', [['Página'], ['Vezes vista', true], ['Visitantes', true]],
      v.paginas.map((l) => [criar('span', { class: 'quebra' }, nomeDe(PAGINAS, l.nome)), numero(l.vezes), numero(l.visitantes)])) : vazio('Nada neste período.')),
    cartao('Por onde entram', { classe: 'c12', lado: 'primeira página da visita' }, quadro('Visitas por página de entrada', 'Página', v.entradas, (n) => nomeDe(PAGINAS, n))),
    cartao('O que procuram na loja', { classe: 'c12' }, v.buscas.length ? tabela('Buscas dentro da loja', [['Busca'], ['Vezes', true]], v.buscas.map((b) => [criar('span', { class: 'quebra' }, b.nome), numero(b.vezes)])) : vazio('O Analytics não registrou buscas neste período.')),
    cartao('Aparelho', { lado: 'visitas' }, fatias(v.aparelhos, APARELHOS)),
    cartao('Novos ou de volta', { lado: 'visitas' }, fatias(v.retorno, RETORNO)),
    cartao('Estados', { classe: 'c12', lado: 'de onde a pessoa acessa' }, quadro('Visitas por estado', 'Estado', v.estados, estado),
      criar('details', {}, criar('summary', {}, 'Ver por cidade'), quadro('Visitas por cidade', 'Cidade', v.cidades, (n) => nomeDe(SEM_NOME, n)))),
  )
}
