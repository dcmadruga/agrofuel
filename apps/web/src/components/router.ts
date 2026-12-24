"use client";
import { useEffect, useState } from "react";

export type Route = "painel" | "abastecimento" | "estoque" | "maquinas" | "consumo" | "automacao" | "cadastros" | "compras" | "relatorios" | "usuarios" | `maquina-${string}`;
const KNOWN = ["painel", "abastecimento", "estoque", "maquinas", "consumo", "automacao", "cadastros", "compras", "relatorios", "usuarios"];

function parse(): Route {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  if (KNOWN.includes(h) || h.startsWith("maquina-")) return h as Route;
  return "painel";
}

/** Roteamento por hash (#painel, #estoque...), compatível com hospedagem estática. */
export function useHashRoute() {
  const [route, setRoute] = useState<Route>("painel");
  useEffect(() => {
    const on = () => { setRoute(parse()); window.scrollTo(0, 0); };
    on();
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (r: Route) => { if (window.location.hash.slice(1) === r) setRoute(r); else window.location.hash = r; };
  return { route, go };
}
