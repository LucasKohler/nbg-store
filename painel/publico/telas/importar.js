// As mesmas colunas de src/rotas/importar.ts. O que não está aqui nem sai do navegador
const COLUNAS = {
  pedidos: ['pedido', 'situacao', 'criado_em', 'pago_em', 'enviado_em', 'peca', 'variacao', 'quantidade', 'pecas_por_unidade', 'valor', 'taxas', 'frete_loja', 'estorno'],
  repasses: ['pedido', 'taxas', 'frete_loja', 'estorno'],
  videos: ['link', 'titulo', 'publicado_em', 'views', 'curtidas', 'comentarios', 'compartilhamentos', 'salvos'],
}
const ENVIOS = {
  'pedidos shopee': 'Shopee: pedidos', 'repasses shopee': 'Shopee: repasses',
  'pedidos tiktok_shop': 'TikTok Shop: pedidos', 'repasses tiktok_shop': 'TikTok Shop: repasses',
  'videos tiktok': 'TikTok: vídeos',
}
const REGRAS = {
  pedidos: ['Uma linha por peça. Pedido com duas peças ocupa duas linhas, com o mesmo número. Ao reenviar, mande todas as linhas do pedido.',
    'situacao: pendente, pago, enviado (a caminho), entregue, cancelado ou devolvido. Cancelado é só o que não foi enviado.',
    'valor: total da linha em reais, já com o desconto dado pela loja.',
    'pecas_por_unidade: obrigatório em kit. Um kit de 2 leva 2.',
    'taxas, frete_loja e estorno: do pedido inteiro. Deixe vazio quando não souber e use 0 só quando for zero mesmo. Devolvido sem estorno fica incompleto.'],
  repasses: ['Completa pedidos já enviados, com o que o relatório de repasses informa.', 'taxas: soma de comissão, taxa de serviço e taxa de transação.', 'Campo vazio não apaga o que já está gravado.'],
  videos: ['Uma linha por vídeo, com o endereço completo.', 'Números inteiros: 1.234, e não 1,2 mil.', 'Os números valem para hoje.'],
}
const POR_VEZ = 50
// O mesmo filtro de src/rotas/importar.ts, para o dado nem sair do navegador
const LIVRES = ['peca', 'variacao', 'titulo']
const PESSOAL = /(?:\d[\s().+/-]*){9}|\b\d{2}\.?\d{3}-?\d{3}\b|\S@\S+\.\S/

/** Tabela colada do Excel (tabulação) ou CSV com ponto e vírgula ou vírgula, com aspas. */
export function lerTabela(texto) {
  const limpo = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const cabecalho = limpo.trimStart().split('\n')[0]
  const separador = ['\t', ';', ','].find((s) => cabecalho.includes(s)) ?? ';'
  const linhas = [[]]
  let celula = ''
  let aspas = false
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i]
    if (aspas) {
      if (c !== '"') celula += c
      else if (limpo[i + 1] === '"') { celula += '"'; i++ } else aspas = false
    } else if (c === '"' && !celula) aspas = true
    else if (c === separador) { linhas.at(-1).push(celula); celula = '' }
    else if (c === '\n') { linhas.at(-1).push(celula); celula = ''; linhas.push([]) }
    else celula += c
  }
  if (aspas) throw new Error('A tabela tem aspas abertas e não fechadas.')
  linhas.at(-1).push(celula)
  return linhas.map((valores, i) => ({ numero: i + 1, valores: valores.map((v) => v.trim()) })).filter((l) => l.valores.some(Boolean))
}

export function montarLinhas(texto, tipo) {
  const [topo, ...resto] = lerTabela(texto)
  if (!topo || !resto.length) throw new Error('Cole a tabela com o cabeçalho e ao menos uma linha.')
  const colunas = topo.valores.map((c) => c.toLowerCase())
  const sobra = colunas.filter((c) => !COLUNAS[tipo].includes(c))
  if (sobra.length) throw new Error(`O painel não usa: ${sobra.map((c) => c || '(sem nome)').join(', ')}. Apague e tente de novo. Dados de clientes não entram aqui.`)
  if (new Set(colunas).size < colunas.length) throw new Error('Há uma coluna repetida no cabeçalho.')
  return resto.map(({ numero, valores }) => {
    if (valores.length !== colunas.length) throw new Error(`Linha ${numero}: tem ${valores.length} colunas, e o cabeçalho tem ${colunas.length}.`)
    const suspeita = colunas.find((c, i) => LIVRES.includes(c) && PESSOAL.test(valores[i]))
    if (suspeita) throw new Error(`Linha ${numero}, coluna ${suspeita}: parece ter telefone, documento, CEP ou e-mail. Dados de clientes não entram aqui.`)
    return { numero, ...Object.fromEntries(colunas.map((c, i) => [c, valores[i]])) }
  })
}

/** Lotes pequenos, sem separar as linhas de um mesmo pedido. */
export function dividir(linhas) {
  const grupos = new Map()
  for (const linha of linhas) {
    const chave = linha.pedido ?? linha.link
    grupos.set(chave, [...(grupos.get(chave) ?? []), linha])
  }
  const lotes = [[]]
  for (const grupo of grupos.values()) {
    if (lotes.at(-1).length && lotes.at(-1).length + grupo.length > POR_VEZ) lotes.push([])
    lotes.at(-1).push(...grupo)
  }
  return lotes
}

export async function montar(area, { criar, por, buscarJson, campo, formulario, filtros, cabecalho, cartao, aviso, parametros, ir }) {
  const envio = ENVIOS[parametros.get('envio')] ? parametros.get('envio') : 'pedidos shopee'
  const [tipo, canal] = envio.split(' ')
  const escolha = filtros(parametros, [campo('O que vai enviar', 'envio', {}, ENVIOS)], ir)
  const texto = criar('textarea', { name: 'tabela', rows: 10, spellcheck: 'false', placeholder: COLUNAS[tipo].join(';') })
  const arquivo = criar('input', { type: 'file', accept: '.csv,.tsv,.txt', async onchange() { if (this.files[0]) texto.value = await this.files[0].text() } })
  const resultado = criar('div', { role: 'status' })
  por(area,
    cabecalho('Importar'),
    criar('p', { class: 'apagado' }, 'Para o que o painel não consegue ler sozinho. Uma IA pode preencher esta tela por você. Enviar a mesma tabela duas vezes não duplica nada.'),
    escolha,
    cartao('1. Prepare a tabela com estas colunas', {},
      criar('p', {}, criar('code', { id: 'colunas' }, COLUNAS[tipo].join(';'))),
      criar('ul', {}, REGRAS[tipo].map((r) => criar('li', {}, r))),
      criar('p', { class: 'apagado' }, 'Não envie nome, endereço, telefone nem documento de clientes.')),
    cartao('2. Escolha o arquivo ou cole a tabela', {}, formulario([criar('label', {}, 'Arquivo CSV (opcional)', arquivo), criar('label', {}, 'Tabela', texto),
      tipo === 'pedidos' && campo('Se o pedido já estiver no painel', 'trocar', {}, { '': 'Atualizar, com as mesmas peças', sim: 'Trocar a lista de peças' })], 'Enviar', async ({ tabela, trocar }) => {
      resultado.replaceChildren()
      const lotes = dividir(montarLinhas(tabela, tipo))
      let gravados = 0
      const faltaram = []
      const contar = () => resultado.replaceChildren(
        criar('p', {}, `${gravados} ${tipo === 'videos' ? 'vídeo(s)' : 'pedido(s)'} gravado(s).`),
        faltaram.length ? aviso('atencao', `Pedidos que ainda não estão no painel: ${faltaram.join(', ')}. Envie primeiro a tabela de pedidos.`) : '')
      for (const linhas of lotes) {
        // Se um lote falhar, os anteriores já estão gravados e a contagem fica na tela
        const r = await buscarJson('/api/importar', { tipo, canal, linhas, trocar: trocar === 'sim' })
        gravados += r.gravados
        faltaram.push(...r.naoEncontrados)
        contar()
      }
    }), resultado),
  )
}
