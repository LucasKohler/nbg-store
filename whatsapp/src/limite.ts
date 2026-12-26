import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";

export interface ContextoLimitado {
  ctx: Contexto;
  excedeu: () => boolean;
  chamadas: () => number;
  restantes: () => number;
}

/** Envolve um contexto para não passar de `maximo` chamadas externas por requisição. */
export function limitarChamadas(
  ctx: Contexto,
  maximo = 50,
): ContextoLimitado {
  let total = 0;
  let estourou = false;
  const ctxLimitado: Contexto = {
    ...ctx,
    buscar: ((entrada: RequestInfo | URL, init?: RequestInit) => {
      if (total >= maximo) {
        estourou = true;
        return Promise.reject(new ErroServico("limite", "limite"));
      }
      total++;
      return ctx.buscar(entrada, init);
    }) as typeof fetch,
  };
  return {
    ctx: ctxLimitado,
    excedeu: () => estourou,
    chamadas: () => total,
    restantes: () => Math.max(0, maximo - total),
  };
}
