import type { Centavos, PedidoCalculo, Pendencia, Resultado, Vigentes } from "./tipos.ts";

/** `centesimos` em centésimos de 1%: 369 = 3,69%. Arredonda para o centavo mais próximo. */
export function percentual(valor: Centavos, centesimos: number): Centavos {
  return Math.round((valor * centesimos) / 10_000);
}

export function calcularPedido(p: PedidoCalculo, v: Vigentes): Resultado {
  if (p.situacao === "cancelado" && !p.enviado) {
    return { taxaEstimada: 0, embalagem: 0, imposto: 0, custos: p.itens.map(() => 0), lucro: 0, pendencias: [] };
  }
  const faltas = new Set<Pendencia>();
  const custos = p.itens.map((item) => {
    const ficaram = item.quantidade - item.voltou;
    if (ficaram <= 0) return 0;
    if (item.custoUnitario === null) {
      faltas.add(item.temTipo ? "custo" : "tipo");
      return null;
    }
    return item.custoUnitario * ficaram;
  });
  const pago = p.receita + (p.freteCliente ?? 0);
  const taxaEstimada = v.taxa && percentual(pago, v.taxa.percentual) + v.taxa.fixo;
  const taxa = p.taxaConfirmada ?? taxaEstimada;
  const imposto = v.imposto === null || p.estornado === null
    ? null
    : percentual(Math.max(0, p.receita - p.estornado), v.imposto);

  if (v.embalagem === null) faltas.add("embalagem");
  if (v.imposto === null) faltas.add("imposto");
  if (taxa === null) faltas.add("taxa");
  if (p.freteLoja === null) faltas.add("frete");
  if (p.freteCliente === null) faltas.add("frete_cliente");
  if (p.estornado === null) faltas.add("estorno");

  const lucro = faltas.size || p.situacao === "pendente"
    ? null
    : pago - p.estornado! - taxa! - soma(custos as number[]) - v.embalagem! - p.freteLoja! - imposto!;
  return {
    taxaEstimada, embalagem: v.embalagem, imposto, custos, lucro,
    pendencias: p.situacao === "pendente" ? [] : [...faltas],
  };
}

export function soma(valores: number[]): number {
  return valores.reduce((total, valor) => total + valor, 0);
}

/** Divide `total` na proporção dos pesos, sem sobrar nem faltar centavo. */
export function ratear(total: Centavos, pesos: number[]): Centavos[] {
  const somaPesos = soma(pesos);
  const usados = somaPesos > 0 ? pesos : pesos.map(() => 1);
  const base = somaPesos > 0 ? somaPesos : pesos.length;
  const sinal = total < 0 ? -1 : 1;
  const exatos = usados.map((peso) => (Math.abs(total) * peso) / base);
  const partes = exatos.map(Math.floor);
  let resta = Math.abs(total) - soma(partes);
  const ordem = exatos.map((valor, i) => ({ i, fracao: valor - Math.floor(valor) })).sort((a, b) => b.fracao - a.fracao || a.i - b.i);
  for (const { i } of ordem) {
    if (resta <= 0) break;
    partes[i]++;
    resta--;
  }
  return partes.map((parte) => parte * sinal || 0);
}

/** Com menos casos que isto, uma taxa ou mediana muda demais com um caso só. */
const MINIMO = 20;
export const taxa = (parte: number, casos: number) => ({ casos, parte, taxa: casos < MINIMO ? null : parte / casos });
export function mediana(valores: number[]) {
  const casos = valores.length;
  if (casos < MINIMO) return { casos, mediana: null };
  const ordem = [...valores].sort((a, b) => a - b);
  return { casos, mediana: (ordem[Math.floor((casos - 1) / 2)] + ordem[Math.floor(casos / 2)]) / 2 };
}
