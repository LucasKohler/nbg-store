import type { Tarefa } from "./tipos.ts";
import { instagram } from "./fontes/instagram.ts";
import { historico, pedidos, produtos, telefones } from "./fontes/nuvemshop.ts";
import { youtube } from "./fontes/youtube.ts";
import { recalculo } from "./recalculo.ts";

export const TAREFAS: Tarefa[] = [recalculo, produtos, pedidos, historico, telefones, youtube, instagram];
