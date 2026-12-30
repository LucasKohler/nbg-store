// A consulta de cliente para o atendimento. Lida da loja na hora: nada daqui vai para o banco, e o registro só leva o número do pedido.
import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { codigoDoTelefone, normalizarTelefone } from "./clientes.ts";
import { centavos, consultarLoja } from "./fontes/nuvemshop.ts";
import { ErroCampo } from "./http.ts";
import { ler } from "./somas.ts";

const MAXIMO = 5;
const CAMPOS_BUSCA = "id,number,created_at,status,payment_status,shipping_status,total,contact_name,shipping_address";
// Lista fechada: sem documento, bandeira do cartão nem anotações da loja
const CAMPOS_ABERTO = `${CAMPOS_BUSCA},contact_email,contact_phone,paid_at,cancelled_at,payment_details,products,fulfillments`;

const texto = (valor: unknown): string | null => (typeof valor === "number" || (typeof valor === "string" && valor.trim()) ? String(valor).trim() : null);

/** Falha da loja vira uma explicação para o agente, sem nada do que a loja respondeu. */
async function daLoja<T>(ler: () => Promise<T>): Promise<T> {
  try {
    return await ler();
  } catch (erro) {
    if (!(erro instanceof ErroServico)) throw erro;
    console.error(JSON.stringify({ atendimento: "falhou", erro: erro.message }));
    throw new ErroCampo("", `A loja não respondeu a consulta (${erro.message}). Tente de novo.`);
  }
}

/** Null se a loja não tem esse pedido. */
async function lerUm(ctx: Contexto, id: string, fields: string): Promise<any> {
  try {
    return await consultarLoja(ctx, `orders/${id}`, { fields, aggregates: "fulfillment_orders" });
  } catch (erro) {
    if (erro instanceof ErroServico && String(erro.codigo).startsWith("404")) return null;
    throw erro;
  }
}

async function porTelefone(ctx: Contexto, telefone: string): Promise<{ achados: any[]; temMais: boolean }> {
  const codigo = await codigoDoTelefone(ctx);
  if (!codigo) throw new ErroCampo("busca", "A busca por telefone não está ligada. Use o número do pedido, o nome ou o e-mail.");
  const ids = await ler<{ pedido_id: string }>(ctx, "select pedido_id from contatos where telefone = ? order by cast(pedido_id as integer) desc limit ?", await codigo(telefone), MAXIMO + 1);
  const achados = await Promise.all(ids.slice(0, MAXIMO).map((l) => lerUm(ctx, l.pedido_id, `${CAMPOS_BUSCA},contact_phone`)));
  // A loja pode ter corrigido o telefone depois da última leitura: vale o de agora
  return { achados: achados.filter((p) => p && normalizarTelefone(p.contact_phone) === telefone), temMais: ids.length > MAXIMO };
}

async function porTexto(ctx: Contexto, q: string): Promise<{ achados: any[]; temMais: boolean }> {
  const lista = await consultarLoja(ctx, "orders", { q, status: "any", fields: CAMPOS_BUSCA, per_page: "50" });
  if (!Array.isArray(lista)) throw new ErroServico("nuvemshop", "formato");
  // A busca da loja também traz números parecidos, que são de outros clientes
  const achados = (/^\d+$/.test(q) ? lista.filter((p) => String(p.number) === q) : lista).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return { achados: achados.slice(0, MAXIMO), temMais: achados.length > MAXIMO };
}

const registrar = (ctx: Contexto, quem: string, pedidos: unknown[]) => console.log(JSON.stringify({ atendimento: ctx.agora().toISOString(), quem, pedidos }));

export async function buscarCliente(ctx: Contexto, recebida: string, quem: string) {
  const busca = recebida.trim().replace(/^#\s*/, "");
  const soNumeros = /^[\d\s()+.-]+$/.test(busca);
  const telefone = soNumeros ? normalizarTelefone(busca) : null;
  if (!soNumeros && (busca.length < 3 || busca.length > 100)) throw new ErroCampo("busca", "Informe o telefone com DDD, o número do pedido, o nome ou o e-mail.");
  if (soNumeros && !telefone && !/^\d{1,9}$/.test(busca)) throw new ErroCampo("busca", "Telefone precisa do DDD, e o número do pedido só tem números.");
  const { achados, temMais } = await daLoja(() => (telefone ? porTelefone(ctx, telefone) : porTexto(ctx, busca)));
  registrar(ctx, quem, achados.map((p) => p.number));
  return {
    temMais,
    pedidos: achados.map((p) => ({
      id: String(p.id), numero: String(p.number), criadoEm: texto(p.created_at), nome: texto(p.contact_name),
      cidade: texto(p.shipping_address?.city), estado: texto(p.shipping_address?.province),
      situacao: texto(p.status), pagamento: texto(p.payment_status), envio: texto(p.shipping_status), total: centavos(p.total),
    })),
  };
}

export async function pedidoDoCliente(ctx: Contexto, id: string, quem: string) {
  if (!/^\d{1,20}$/.test(id)) throw new ErroCampo("id", "Use o id que vem em cliente_buscar.");
  const p = await daLoja(() => lerUm(ctx, id, CAMPOS_ABERTO));
  if (!p) throw new ErroCampo("id", "A loja não encontrou esse pedido. Use o id que vem em cliente_buscar, e não o número.");
  registrar(ctx, quem, [p.number]);
  const envios: any[] = [p.fulfillment_orders, p.fulfillments].find((lista) => Array.isArray(lista) && lista.length) ?? [];
  const casa = p.shipping_address ?? {};
  return {
    id: String(p.id), numero: String(p.number), situacao: texto(p.status), criadoEm: texto(p.created_at), canceladoEm: texto(p.cancelled_at), total: centavos(p.total),
    contato: { nome: texto(p.contact_name), email: texto(p.contact_email), telefone: texto(p.contact_phone) },
    entrega: {
      recebe: texto(casa.name), rua: texto(casa.address), numero: texto(casa.number), complemento: texto(casa.floor), bairro: texto(casa.locality),
      cidade: texto(casa.city), estado: texto(casa.province), cep: texto(casa.zipcode),
    },
    pecas: (p.products ?? []).map((i: any) => ({
      nome: texto(i.name_without_variants) ?? texto(i.name), variacao: (i.variant_values ?? []).filter((v: unknown) => typeof v === "string").join(" / ") || null,
      quantidade: Number(i.quantity), preco: centavos(i.price),
    })),
    pagamento: { situacao: texto(p.payment_status), forma: texto(p.payment_details?.method), parcelas: Number(p.payment_details?.installments) || null, pagoEm: texto(p.paid_at) },
    envio: texto(p.shipping_status),
    envios: envios.map((e) => ({
      situacao: texto(e.status), tipo: texto(e.shipping?.type), transportadora: texto(e.shipping?.carrier?.name), servico: texto(e.shipping?.option?.name),
      enviadoEm: texto(e.fulfilled_at), previsao: { de: texto(e.shipping?.min_delivery_date), ate: texto(e.shipping?.max_delivery_date) },
      rastreio: { codigo: texto(e.tracking_info?.code), link: texto(e.tracking_info?.url) },
    })),
  };
}
