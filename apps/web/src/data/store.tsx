"use client";
// Repositório demo em memória + localStorage. Na Fase 3 este provider passa a
// chamar a API; as telas continuam usando o mesmo hook `useDemo`.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DemoState, ID } from "@/domain/types";
import { buildDemoState, emptyState, DEMO_VERSION } from "./seed";

const KEY = "agrofuel-demo-v1";
export type LoadStatus = "loading" | "ready" | "error";
export type Scenario = "normal" | "vazio" | "erro";

interface Ctx {
  state: DemoState;
  status: LoadStatus;
  scenario: Scenario;
  farmId: ID | "all";
  setFarmId: (f: ID | "all") => void;
  /** Aplica um comando; propaga ValidationError para o formulário. */
  run: <T = void>(fn: (s: DemoState) => DemoState | [DemoState, T]) => T | undefined;
  reset: () => void;
  setScenario: (s: Scenario) => void;
  retry: () => void;
  toast: (msg: string, tone?: "ok" | "erro") => void;
  toasts: { id: number; msg: string; tone: "ok" | "erro" }[];
}

const C = createContext<Ctx | null>(null);

function load(): DemoState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as DemoState;
    if (s.version !== DEMO_VERSION) return null;
    return { ...s, farmSettings: s.farmSettings ?? {} }; // dados salvos antes desta configuração
  } catch { return null; }
}
function save(s: DemoState) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento: segue em memória */ } }

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => emptyState(buildDemoState()));
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [scenario, setScenarioRaw] = useState<Scenario>("normal");
  const [farmId, setFarmIdRaw] = useState<ID | "all">("all");
  const [toasts, setToasts] = useState<Ctx["toasts"]>([]);
  const real = useRef<DemoState | null>(null);

  const finish = useCallback((sc: Scenario) => {
    // Atraso proposital para mostrar o estado de carregamento.
    window.setTimeout(() => {
      if (sc === "erro") { setStatus("error"); return; }
      const base = real.current ?? load() ?? buildDemoState();
      real.current = base;
      try { const f = localStorage.getItem(KEY + ":farm"); if (f && (f === "all" || base.farms.some((x) => x.id === f))) setFarmIdRaw(f); } catch {}
      setState(sc === "vazio" ? emptyState(base) : base);
      setStatus("ready");
    }, 650);
  }, []);
  const boot = useCallback((sc: Scenario) => { setStatus("loading"); finish(sc); }, [finish]);

  useEffect(() => {
    finish("normal");
  }, [finish]);

  const toast = useCallback((msg: string, tone: "ok" | "erro" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const run = useCallback(<T,>(fn: (s: DemoState) => DemoState | [DemoState, T]) => {
    const r = fn(state); // lança ValidationError sem alterar nada
    const [next, out] = Array.isArray(r) ? r : [r, undefined];
    setState(next);
    if (scenario === "normal") { real.current = next; save(next); }
    return out as T | undefined;
  }, [state, scenario]);

  const value = useMemo<Ctx>(() => ({
    state, status, scenario, farmId, toasts, toast, run,
    setFarmId: (f) => { setFarmIdRaw(f); try { localStorage.setItem(KEY + ":farm", f); } catch {} },
    reset: () => { try { localStorage.removeItem(KEY); } catch {} real.current = buildDemoState(); setScenarioRaw("normal"); boot("normal"); toast("Dados de demonstração restaurados."); },
    setScenario: (sc) => { setScenarioRaw(sc); boot(sc); },
    retry: () => { setScenarioRaw("normal"); boot("normal"); },
  }), [state, status, scenario, farmId, toasts, toast, run, boot]);

  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useDemo() {
  const c = useContext(C);
  if (!c) throw new Error("useDemo fora do DemoProvider");
  return c;
}

/** Recorte do estado pela propriedade selecionada no topo. */
export function useScoped() {
  const { state, farmId } = useDemo();
  return useMemo(() => {
    const inFarm = <T extends { farmId: ID }>(xs: T[]) => (farmId === "all" ? xs : xs.filter((x) => x.farmId === farmId));
    return {
      farms: farmId === "all" ? state.farms : state.farms.filter((f) => f.id === farmId),
      tanks: inFarm(state.tanks),
      pumps: inFarm(state.pumps),
      machines: inFarm(state.machines),
      movements: inFarm(state.movements),
      refuelings: inFarm(state.refuelings),
      receipts: inFarm(state.receipts),
      transfers: inFarm(state.transfers),
      inventories: inFarm(state.inventories),
      devices: inFarm(state.devices),
      operators: farmId === "all" ? state.operators : state.operators.filter((o) => o.farmIds.includes(farmId)),
    };
  }, [state, farmId]);
}
