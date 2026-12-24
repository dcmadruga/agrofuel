"use client";
// Estado das telas. Dois modos:
// - demonstração (padrão, sem NEXT_PUBLIC_API_URL): dados fictícios em memória + localStorage;
// - conectado (NEXT_PUBLIC_API_URL definido): login, escolha da empresa e dados reais da API.
// As telas usam o mesmo hook `useDemo` e as mesmas `actions` nos dois modos.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { can as roleCan, type Permission, type Role } from "@agrofuel/domain/roles";
import type { DemoState, ID } from "@/domain/types";
import { buildDemoState, emptyState, DEMO_VERSION } from "./seed";
import { Api, API_MODE, ApiError, devLogin, isNetworkError, loadSession, saveSession, type Session } from "./api";
import { currentSession, freshToken, signIn, signOut, SUPABASE_AUTH } from "./auth";
import { cacheGet, cacheSet, queueAll, queueDelete, queuePut, type QueuedRefueling } from "./offline";
import { loadRemote, type Me } from "./remote";
import { demoActions, remoteActions, type Actions, type Enqueue } from "./actions";

const KEY = "agrofuel-demo-v1";
const ACTION_NAMES: (keyof Actions)[] = ["addRefuel", "reverseRefuel", "addReceipt", "addTransfer", "addInventory", "setFarmPolicies", "addMachine", "setMachineActive", "addDevice"];
const COMPANY_KEY = "agrofuel-company";
export type LoadStatus = "loading" | "ready" | "error" | "login" | "choose-company";
export type Scenario = "normal" | "vazio" | "erro";

interface Ctx {
  mode: "demo" | "api";
  state: DemoState;
  status: LoadStatus;
  scenario: Scenario;
  farmId: ID | "all";
  setFarmId: (f: ID | "all") => void;
  /** Ações das telas (gravam no navegador ou na API, conforme o modo). Lançam ValidationError. */
  actions: Actions;
  /** No modo conectado, segue as permissões do papel; na demonstração, tudo liberado. */
  can: (p: Permission) => boolean;
  /** Só na demonstração: aplica um comando em memória. */
  run: <T = void>(fn: (s: DemoState) => DemoState | [DemoState, T]) => T | undefined;
  reset: () => void;
  setScenario: (s: Scenario) => void;
  retry: () => void;
  toast: (msg: string, tone?: "ok" | "erro") => void;
  toasts: { id: number; msg: string; tone: "ok" | "erro" }[];
  // modo conectado
  api: Api | null;
  me: Me | null;
  role: Role | null;
  error: string;
  login: (email: string, password?: string) => Promise<void>;
  /** Sessão obtida fora do login comum (ex.: cadastro sem confirmação de e-mail). */
  signedIn: (s: Session) => Promise<void>;
  logout: () => void;
  selectCompany: (id: string) => void;
  reload: () => Promise<void>;
  /** Modo conectado: há conexão com o servidor agora? */
  online: boolean;
  /** Dados exibidos vêm da cópia guardada no aparelho (aberto sem internet). */
  fromCache: boolean;
  /** Abastecimentos guardados neste aparelho para esta empresa e este usuário. */
  queue: QueuedRefueling[];
  syncing: boolean;
  syncNow: () => Promise<void>;
  discardQueued: (id: string) => Promise<void>;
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
const getItem = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const setItem = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* idem */ } };

/** Com Supabase, cada chamada pega o token renovado; no login de desenvolvimento, o token salvo. */
const tokenOf = (s: Session) => (SUPABASE_AUTH ? () => freshToken(s.token) : s.token);
/** Sessão guardada: a do Supabase (fonte da verdade) ou a do login de desenvolvimento. */
async function restore(): Promise<Session | null> {
  if (!SUPABASE_AUTH) return loadSession();
  const s = await currentSession().catch(() => null);
  return s ?? (typeof navigator !== "undefined" && !navigator.onLine ? loadSession() : null);
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => emptyState(buildDemoState()));
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [scenario, setScenarioRaw] = useState<Scenario>("normal");
  const [farmId, setFarmIdRaw] = useState<ID | "all">("all");
  const [toasts, setToasts] = useState<Ctx["toasts"]>([]);
  const [api, setApi] = useState<Api | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [queueAllItems, setQueueAllItems] = useState<QueuedRefueling[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const real = useRef<DemoState | null>(null);
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  const getState = useCallback(() => stateRef.current, []);

  const restoreFarm = useCallback((s: DemoState) => {
    const f = getItem(KEY + ":farm");
    setFarmIdRaw(f && (f === "all" || s.farms.some((x) => x.id === f)) ? f : "all");
  }, []);

  // ── demonstração ──
  const finish = useCallback((sc: Scenario) => {
    // Atraso proposital para mostrar o estado de carregamento.
    window.setTimeout(() => {
      if (sc === "erro") { setStatus("error"); return; }
      const base = real.current ?? load() ?? buildDemoState();
      real.current = base;
      restoreFarm(base);
      setState(sc === "vazio" ? emptyState(base) : base);
      setStatus("ready");
    }, 650);
  }, [restoreFarm]);
  const boot = useCallback((sc: Scenario) => { setStatus("loading"); finish(sc); }, [finish]);

  // ── modo conectado ──
  const logout = useCallback(() => { saveSession(null); if (SUPABASE_AUTH) void signOut(); setApi(null); setMe(null); setStatus("login"); }, []);
  const openCompany = useCallback(async (session: Session, who: Me, companyId: string) => {
    setStatus("loading");
    const client = new Api(tokenOf(session), companyId, logout);
    const cacheKey = `snapshot:${companyId}:${who.id}`;
    try {
      const s = await loadRemote(client, who);
      setItem(COMPANY_KEY, companyId);
      setApi(client); setState(s); restoreFarm(s); setFromCache(false); setOnline(true); setStatus("ready");
      void cacheSet(cacheKey, s).catch(() => undefined);
    } catch (e) {
      const cached = isNetworkError(e) ? await cacheGet<DemoState>(cacheKey).catch(() => undefined) : undefined;
      if (cached) {
        // Sem internet: abre com a última cópia; abastecimentos vão para a fila do aparelho.
        setItem(COMPANY_KEY, companyId);
        setApi(client); setState(cached); restoreFarm(cached); setFromCache(true); setOnline(false); setStatus("ready");
        return;
      }
      setError(e instanceof Error ? e.message : "Erro ao carregar");
      setApi(client); setStatus("error");
    }
  }, [logout, restoreFarm]);
  const start = useCallback(async (session: Session | null) => {
    if (!session) { setStatus("login"); return; }
    setStatus("loading");
    try {
      const raw = await new Api(tokenOf(session)).get<{ user: { id: string; email: string; name: string }; companies: Me["companies"] }>("/me");
      const who: Me = { ...raw.user, companies: raw.companies };
      setMe(who);
      const saved = getItem(COMPANY_KEY);
      const pick = who.companies.find((c) => c.id === saved) ?? (who.companies.length === 1 ? who.companies[0] : null);
      if (pick) await openCompany(session, who, pick.id);
      else setStatus("choose-company");
      void cacheSet(`me:${session.email}`, who).catch(() => undefined);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { saveSession(null); setStatus("login"); return; }
      if (isNetworkError(e)) {
        const who = await cacheGet<Me>(`me:${session.email}`).catch(() => undefined);
        const saved = getItem(COMPANY_KEY);
        if (who && saved && who.companies.some((c) => c.id === saved)) { setMe(who); await openCompany(session, who, saved); return; }
      }
      setError(e instanceof Error ? e.message : "Erro ao carregar"); setStatus("error");
    }
  }, [openCompany]);

  useEffect(() => {
    const id = window.setTimeout(() => { if (API_MODE) void restore().then(start); else finish("normal"); }, 0);
    return () => window.clearTimeout(id);
  }, [finish, start]);

  const toast = useCallback((msg: string, tone: "ok" | "erro" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const run = useCallback(<T,>(fn: (s: DemoState) => DemoState | [DemoState, T]) => {
    const r = fn(stateRef.current); // lança ValidationError sem alterar nada
    const [next, out] = Array.isArray(r) ? r : [r, undefined];
    stateRef.current = next;
    setState(next);
    if (scenario === "normal") { real.current = next; save(next); }
    return out as T | undefined;
  }, [scenario]);

  const reload = useCallback(async () => {
    if (!api || !me) return;
    const s = await loadRemote(api, me);
    stateRef.current = s;
    setState(s);
  }, [api, me]);

  // ── fila offline ──
  const refreshQueue = useCallback(async () => { setQueueAllItems(await queueAll().catch(() => [])); }, []);
  const enqueue = useCallback<Enqueue>(async (payload, key, summary) => {
    if (!api || !me) return;
    await queuePut({ id: key, companyId: api.companyId!, userId: me.id, createdAt: new Date().toISOString(), payload, summary, status: "pendente", attempts: 0 });
    setOnline(false);
    await refreshQueue();
  }, [api, me, refreshQueue]);

  /**
   * Envia a fila, do mais antigo ao mais novo, cada item com a própria Idempotency-Key.
   * Recusa do servidor (regra de negócio) marca o item como recusado e segue; falta de rede para tudo.
   */
  const syncNow = useCallback(async () => {
    if (!api || !me || syncingRef.current) return;
    syncingRef.current = true; setSyncing(true);
    let sent = 0;
    try {
      const mine = (await queueAll()).filter((q) => q.companyId === api.companyId && q.userId === me.id && q.status === "pendente");
      for (const item of mine) {
        try {
          await api.post("/refuelings", item.payload, { "idempotency-key": item.id });
          await queueDelete(item.id);
          sent++;
        } catch (e) {
          if (isNetworkError(e)) { setOnline(false); break; }
          if (e instanceof ApiError && e.status === 401) break; // sessão expirada: mantém a fila
          const err = e instanceof ApiError ? e : null;
          await queuePut({ ...item, status: "recusado", error: err?.message ?? "Erro ao enviar", fields: err?.fields, attempts: item.attempts + 1 });
        }
      }
      if (sent) {
        setOnline(true);
        await reload().then(() => setFromCache(false)).catch(() => undefined);
        toast(`${sent} abastecimento(s) da fila enviado(s).`);
      }
    } finally {
      syncingRef.current = false; setSyncing(false);
      await refreshQueue();
    }
  }, [api, me, reload, refreshQueue, toast]);

  const discardQueued = useCallback(async (id: string) => { await queueDelete(id); await refreshQueue(); }, [refreshQueue]);

  // Liga/desliga conforme a rede do aparelho; ao voltar, envia a fila. Também tenta a cada 30 s se houver pendências.
  useEffect(() => {
    if (!API_MODE || !api) return;
    const up = () => { setOnline(true); void syncNow(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const first = window.setTimeout(() => { void refreshQueue().then(() => syncNow()); }, 0);
    const every = window.setInterval(() => { void syncNow(); }, 30_000);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); window.clearTimeout(first); window.clearInterval(every); };
  }, [api, syncNow, refreshQueue]);

  const queue = useMemo(() => queueAllItems.filter((q) => q.companyId === api?.companyId && q.userId === me?.id), [queueAllItems, api, me]);

  // As ações escolhem o modo na hora da chamada (nunca durante a renderização).
  const pick = useCallback(() => (API_MODE && api ? remoteActions(api, getState, reload, enqueue) : demoActions(run)), [api, reload, run, getState, enqueue]);
  const actions = useMemo(() => Object.fromEntries(ACTION_NAMES.map((k) => [k, (...args: unknown[]) => (pick()[k] as (...a: unknown[]) => unknown)(...args)])) as unknown as Actions, [pick]);
  const membership = me?.companies.find((c) => c.id === api?.companyId);
  const role = (membership?.role ?? null) as Role | null;
  // Permissões vêm do servidor (/me); o mapa local é só reserva. O servidor confere de novo em cada ação.
  const perms = membership?.permissions;
  const can = useCallback((p: Permission) => (!API_MODE ? true : perms ? perms.includes(p) : role ? roleCan(role, p) : false), [role, perms]);

  const value = useMemo<Ctx>(() => ({
    mode: API_MODE ? "api" : "demo",
    state, status, scenario, farmId, toasts, toast, run, actions, can, api, me, role, error, reload, logout,
    online, fromCache, queue, syncing, syncNow, discardQueued,
    setFarmId: (f) => { setFarmIdRaw(f); setItem(KEY + ":farm", f); },
    reset: () => { setItem(KEY, null); real.current = buildDemoState(); setScenarioRaw("normal"); boot("normal"); toast("Dados de demonstração restaurados."); },
    setScenario: (sc) => { setScenarioRaw(sc); boot(sc); },
    retry: () => {
      if (API_MODE) { void restore().then(start); return; }
      setScenarioRaw("normal"); boot("normal");
    },
    login: async (email, password) => { const s = SUPABASE_AUTH ? await signIn(email, password ?? "") : await devLogin(email); saveSession(s); await start(s); },
    signedIn: async (s) => { saveSession(s); await start(s); },
    selectCompany: (id) => { const s = loadSession(); if (s && me) void openCompany(s, me, id); },
  }), [state, status, scenario, farmId, toasts, toast, run, actions, can, api, me, role, error, reload, logout, boot, start, openCompany, online, fromCache, queue, syncing, syncNow, discardQueued]);

  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useDemo() {
  const c = useContext(C);
  if (!c) throw new Error("useDemo fora do DemoProvider");
  return c;
}

/** Nome de quem fez um registro: operador, usuário da empresa ou "usuário". */
export function personName(s: DemoState, id: ID | undefined) {
  if (!id) return "usuário";
  return s.operators.find((o) => o.id === id)?.name ?? s.userNames?.[id] ?? "usuário";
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
