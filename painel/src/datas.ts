// São Paulo está em UTC-3 o ano inteiro desde 2019, quando acabou o horário de verão.
const FUSO_MS = 3 * 3600_000;
export const MINUTO = 60_000;
export const DIA = 24 * 60 * MINUTO;

export function diaDe(data: Date | string): string {
  return new Date(new Date(data).getTime() - FUSO_MS).toISOString().slice(0, 10);
}

/** Momento, em UTC, em que o dia começa em São Paulo. */
export function inicioDoDia(dia: string): string {
  return new Date(Date.parse(`${dia}T00:00:00.000Z`) + FUSO_MS).toISOString();
}

export function somarDias(dia: string, dias: number): string {
  return new Date(Date.parse(`${dia}T00:00:00.000Z`) + dias * DIA).toISOString().slice(0, 10);
}

/** "2026-12-24" e -1 dão "2026-11". */
export function somarMeses(dia: string, meses: number): string {
  const total = Number(dia.slice(0, 4)) * 12 + Number(dia.slice(5, 7)) - 1 + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function diaValido(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
}
