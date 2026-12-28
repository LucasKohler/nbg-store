export type Centavos = number;

export interface ResultadoBanco<T = Record<string, unknown>> {
  results?: T[];
  meta?: { changes?: number };
}
export interface Sentenca {
  bind(...valores: unknown[]): Sentenca;
  run(): Promise<ResultadoBanco>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<ResultadoBanco<T>>;
}
export interface Banco {
  prepare(sql: string): Sentenca;
  batch(sentencas: Sentenca[]): Promise<ResultadoBanco[]>;
}

export interface Config {
  accessTime: string;
  accessAud: string;
  /** O aplicativo Access dos agentes. Vazio desliga o MCP */
  accessAudMcp: string;
  nuvemshopToken: string;
  nuvemshopLojaId: string;
  inicio: string;
  youtubeChave: string;
  youtubeCanal: string;
  instagramToken: string;
  metaAnunciosToken: string;
  /** O número da conta de anúncios, sem o "act_" */
  metaAnunciosConta: string;
  /** JSON da conta de serviço do Google, como o Google entrega */
  analyticsConta: string;
  analyticsPropriedade: string;
  cifraChave: string;
  telegramBotToken: string;
  telegramChatId: string;
}
export interface Contexto {
  config: Config;
  banco: Banco;
  buscar: typeof fetch;
  agora: () => Date;
}

/** Só a fonte e o código: a mensagem original pode trazer token ou dado de cliente. */
export class ErroServico extends Error {
  servico: string;
  codigo: string | number;
  constructor(servico: string, codigo: string | number) {
    super(`${servico} ${codigo}`);
    this.name = "ErroServico";
    this.servico = servico;
    this.codigo = codigo;
  }
}

export type Situacao = "pendente" | "pago" | "enviado" | "cancelado" | "devolvido";
export type Pendencia = "tipo" | "custo" | "embalagem" | "imposto" | "taxa" | "frete" | "frete_cliente" | "estorno";

export interface PedidoCalculo {
  situacao: Situacao;
  enviado: boolean;
  receita: Centavos;
  /** null = houve estorno, mas o valor não veio */
  estornado: Centavos | null;
  /** null = desconhecido, nos dois fretes */
  freteCliente: Centavos | null;
  freteLoja: Centavos | null;
  taxaConfirmada: Centavos | null;
  itens: { quantidade: number; custoUnitario: Centavos | null; temTipo: boolean; /** unidades */ voltou: number }[];
}
export interface Vigentes {
  embalagem: Centavos | null;
  /** centésimos de 1% */
  imposto: number | null;
  taxa: { percentual: number; fixo: Centavos } | null;
}
export interface Resultado {
  taxaEstimada: Centavos | null;
  embalagem: Centavos | null;
  imposto: Centavos | null;
  custos: (Centavos | null)[];
  lucro: Centavos | null;
  pendencias: Pendencia[];
}

export interface Tarefa {
  fonte: string;
  /** null = só roda quando alguém a coloca na fila */
  intervaloMin: number | null;
  configurada(ctx: Contexto): boolean;
  executar(ctx: Contexto, cursor: string | null): Promise<{ cursor: string | null; terminou: boolean }>;
}

export type Rota = (req: Request, ctx: Contexto, email: string) => Promise<Response | null>;
