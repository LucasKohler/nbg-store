import type { Tarefa } from "./tipos.ts";
import { instagram } from "./fontes/instagram.ts";
import { pedidos, produtos } from "./fontes/nuvemshop.ts";
import { youtube } from "./fontes/youtube.ts";
import { recalculo } from "./recalculo.ts";

export const TAREFAS: Tarefa[] = [recalculo, produtos, pedidos, youtube, instagram];
