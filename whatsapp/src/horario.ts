const TRES_HORAS_MS = 3 * 60 * 60 * 1000;

function doisDigitos(valor: number): string {
  return String(valor).padStart(2, "0");
}

export function lerData(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const normalizado = String(valor).trim().replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const data = new Date(normalizado);
  return Number.isNaN(data.getTime()) ? null : data;
}

export function horaBrasilia(data: Date): number {
  return new Date(data.getTime() - TRES_HORAS_MS).getUTCHours();
}

export function ehSilencioso(data: Date): boolean {
  const hora = horaBrasilia(data);
  return hora >= 22 || hora < 8;
}

export function inicioDiaBrasilia(data: Date, dias: number): Date {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  const meiaNoiteUtc = Date.UTC(
    deslocado.getUTCFullYear(),
    deslocado.getUTCMonth(),
    deslocado.getUTCDate() + dias,
    0,
    0,
    0,
    0,
  );
  return new Date(meiaNoiteUtc + TRES_HORAS_MS);
}

export function dataBrasilia(data: Date): string {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  const ano = deslocado.getUTCFullYear();
  const mes = doisDigitos(deslocado.getUTCMonth() + 1);
  const dia = doisDigitos(deslocado.getUTCDate());
  return `${ano}-${mes}-${dia}`;
}

export function mesBrasilia(data: Date): string {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  const ano = deslocado.getUTCFullYear();
  const mes = doisDigitos(deslocado.getUTCMonth() + 1);
  return `${ano}-${mes}`;
}

export function intervaloMesBrasilia(data: Date): { inicio: Date; fim: Date } {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  const ano = deslocado.getUTCFullYear();
  const mes = deslocado.getUTCMonth();
  const inicio = new Date(Date.UTC(ano, mes, 1, 0, 0, 0, 0) + TRES_HORAS_MS);
  const fim = new Date(Date.UTC(ano, mes + 1, 1, 0, 0, 0, 0) + TRES_HORAS_MS);
  return { inicio, fim };
}

export function ehSegundaBrasilia(data: Date): boolean {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  return deslocado.getUTCDay() === 1;
}

export function formatarHoraBrasilia(data: Date): string {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  return `${doisDigitos(deslocado.getUTCHours())}:${doisDigitos(deslocado.getUTCMinutes())}`;
}

export function formatarDataHoraBrasilia(data: Date): string {
  const deslocado = new Date(data.getTime() - TRES_HORAS_MS);
  const dia = doisDigitos(deslocado.getUTCDate());
  const mes = doisDigitos(deslocado.getUTCMonth() + 1);
  return `${dia}/${mes} às ${formatarHoraBrasilia(data)}`;
}

export function idadeTexto(de: Date, ate: Date): string {
  const diff = Math.max(0, ate.getTime() - de.getTime());
  const minutos = Math.floor(diff / 60_000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas} h`;
  const dias = Math.floor(horas / 24);
  return `${dias} ${dias === 1 ? "dia" : "dias"}`;
}
