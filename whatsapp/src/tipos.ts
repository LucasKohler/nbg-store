export type Tipo =
  | "rastreio"
  | "motoboy"
  | "retirada"
  | "pix"
  | "alerta48h"
  | "carrinho"
  | "avaliacao"
  | "sacola";

export interface Aviso {
  chave: string;
  tipo: Tipo;
  pedido: string;
  telefone: string | null;
  texto: string;
  origemId: string;
  nome?: string;
  codigo?: string;
  link?: string | null;
  valor?: string;
  instrucoes?: string;
  produtos?: string;
  linkCheckout?: string;
  pecas?: number;
  origemSacola?: string;
}

export interface Checkout {
  id: number | string;
  storefront?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  abandoned_checkout_url?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
  products?: ProdutoPedido[] | null;
}

export interface Cliente {
  id?: number | string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  accepts_marketing?: unknown;
}

export interface OpcaoFrete {
  name?: string | null;
}

export interface Frete {
  type?: string | null;
  carrier?: OpcaoFrete | null;
  option?: OpcaoFrete | null;
}

export interface Rastreio {
  code?: string | null;
  url?: string | null;
}

export interface HistoricoEnvio {
  to_status?: string | null;
  happened_at?: string | null;
}

export interface Envio {
  id?: number | string | null;
  status?: string | null;
  shipping?: Frete | null;
  tracking_info?: Rastreio | null;
  fulfilled_at?: string | null;
  updated_at?: string | null;
  status_history?: HistoricoEnvio[] | null;
}

export interface ProdutoPedido {
  name?: string | null;
  quantity?: number | string | null;
  [chave: string]: unknown;
}

export interface Pedido {
  id: number | string;
  number?: number | string | null;
  origin?: string | null;
  channel?: string | null;
  status?: string | null;
  payment_status?: string | null;
  payment_details?: { method?: string | null; [chave: string]: unknown } | null;
  total?: string | number | null;
  currency?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  created_at?: string | null;
  paid_at?: string | null;
  cancelled_at?: string | null;
  updated_at?: string | null;
  products?: ProdutoPedido[] | null;
  fulfillment_orders?: Envio[] | null;
  fulfillments?: Envio[] | null;
}

export interface Config {
  entrega: string;
  avisosAutomaticos: string[];
  testeTelefones: string[];
  nuvemshopToken: string;
  nuvemshopLojaId: string;
  metaToken: string;
  metaAppSecret: string;
  metaVerifyToken: string;
  metaPhoneNumberId: string;
  telegramBotToken: string;
  telegramSegredo: string;
  telegramChatId: string;
  telegramAtendentes: string[];
  urlPublica: string;
  pixValidadeMin: number;
  fretesMotoboy: string[];
  instrucoesRetirada: string;
  tetoMarketingMes: number;
  tarifaMarketing: number;
  categoriaAvaliacao: string;
  modeloSemCupom: string;
  sacolaTelefones: string[];
  origensLoja: string[];
}

export interface Sacola {
  codigo: string;
  origem: string;
  telefone: string | null;
  nome: string | null;
  itens: string;
  pecas: number;
  criada_em: string;
  mudou_em: string;
  ligada_em: string | null;
  lembrete_em: string | null;
  cupom_em: string | null;
}

export interface ResultadoBanco<T = Record<string, unknown>> {
  success?: boolean;
  results?: T[];
  meta?: {
    changes?: number;
    last_row_id?: number;
  };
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

export interface LimitadorSacola {
  limit(opcoes: { key: string }): Promise<{ success: boolean }>;
}

export interface Contexto {
  config: Config;
  banco: Banco;
  buscar: typeof fetch;
  agora: () => Date;
  limitar?: (chave: string) => Promise<{ success?: boolean } | boolean>;
  limitarGeral?: (chave: string) => Promise<{ success?: boolean } | boolean>;
}

export class ErroServico extends Error {
  servico: string;
  status: string | number;
  descricao?: string;

  constructor(servico: string, status: string | number, descricao?: string) {
    super("falha no servico");
    this.name = "ErroServico";
    this.servico = servico;
    this.status = status;
    this.descricao = descricao;
  }
}
