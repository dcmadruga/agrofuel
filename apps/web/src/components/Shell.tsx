"use client";
import { useState, type ReactNode } from "react";
import { ROLE_LABEL, type Permission } from "@agrofuel/domain/roles";
import { useDemo } from "@/data/store";
import { cx, Sheet, Button } from "./ui";
import { IcPainel, IcBomba, IcTanque, IcTrator, IcConsumo, IcAuto, IcMais, IcX, IcEngrenagem, IcEntrada, IcRelatorio, IcUsuarios } from "./icons";
import type { Route } from "./router";

export const NAV: { route: Route; label: string; icon: (p: React.SVGProps<SVGSVGElement>) => ReactNode }[] = [
  { route: "painel", label: "Painel", icon: IcPainel },
  { route: "abastecimento", label: "Abastecimento", icon: IcBomba },
  { route: "estoque", label: "Estoque", icon: IcTanque },
  { route: "maquinas", label: "Máquinas", icon: IcTrator },
  { route: "consumo", label: "Consumo", icon: IcConsumo },
  { route: "automacao", label: "Automação", icon: IcAuto },
];
/** Só no modo conectado (na demonstração, os cadastros já vêm prontos). */
/** Só no modo conectado. `perm`: o item aparece só para quem pode usar a tela. */
const NAV_API: (typeof NAV[number] & { perm?: Permission })[] = [
  { route: "compras", label: "Compras", icon: IcEntrada, perm: "report.read" },
  { route: "relatorios", label: "Relatórios", icon: IcRelatorio, perm: "report.read" },
  { route: "usuarios", label: "Usuários", icon: IcUsuarios, perm: "member.read" },
  { route: "cadastros", label: "Cadastros", icon: IcEngrenagem },
];
const SOON_DEMO = ["Compras", "Operadores", "Relatórios", "Configurações"];
const SOON_API: string[] = [];

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <rect width="34" height="34" rx="9" fill="#f5b301" />
        <path d="M17 6c4.5 5.4 7 9.4 7 12.6A7 7 0 0 1 10 18.6C10 15.4 12.5 11.4 17 6z" fill="#143423" />
        <path d="M13 21.5c2.6-.2 5.4-1.6 7.2-4.2" stroke="#f5b301" strokeWidth="2" strokeLinecap="round" fill="none" />
      </svg>
      <span className={cx("text-[21px] font-extrabold tracking-tight", light ? "text-cab-ink" : "text-ink")}>Agro<span className="text-diesel">Fuel</span></span>
    </span>
  );
}

/** Blocos de seleção de propriedade: o grupo (todas) e uma por fazenda. */
function FarmTiles() {
  const { state, farmId, setFarmId, status } = useDemo();
  const split = (name: string) => { const w = name.toUpperCase().split(" "); return [w[0], w.slice(1).join(" ")]; };
  const tiles = [
    { id: "all", top: "GRUPO", bottom: "TODAS", title: `${state.company.name}: todas as propriedades` },
    ...state.farms.map((f) => { const [t, c] = f.tag && f.code ? [f.tag, f.code] : split(f.name); return { id: f.id, top: t, bottom: c, title: `${f.name} · ${f.city}` }; }),
  ];
  return (
    <div role="radiogroup" aria-label="Propriedade" className="flex gap-2 overflow-x-auto py-2.5 -mx-4 px-4 md:mx-0 md:px-0 [scrollbar-width:none]">
      {tiles.map((t) => {
        const on = farmId === t.id;
        return (
          <button key={t.id} role="radio" aria-checked={on} title={t.title} disabled={status !== "ready"} onClick={() => setFarmId(t.id)}
            className={cx("shrink-0 min-w-[68px] h-[60px] px-2.5 rounded-2xl flex flex-col items-center justify-center leading-[1.05] font-extrabold uppercase text-center transition-colors disabled:opacity-60",
              on ? "bg-diesel text-diesel-ink shadow-[inset_0_-3px_0_rgba(0,0,0,.18)]" : "bg-cab text-cab-ink hover:bg-cab-2 shadow-[inset_0_-3px_0_rgba(0,0,0,.25)]")}>
            <span className="text-[13px] tracking-wide">{t.top}</span>
            <span className="text-[13px] tracking-wide">{t.bottom}</span>
          </button>
        );
      })}
    </div>
  );
}

function DemoPanel({ onDone }: { onDone: () => void }) {
  const { reset, setScenario, scenario } = useDemo();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">Tudo neste protótipo é fictício. O que você registra fica só neste navegador.</p>
      <Button onClick={() => { reset(); onDone(); }}>Restaurar dados de demonstração</Button>
      <p className="text-sm font-semibold mt-2">Ver outros estados da interface</p>
      <div className="grid grid-cols-3 gap-2">
        {(["normal", "vazio", "erro"] as const).map((s) => (
          <Button key={s} size="sm" variant={scenario === s ? "dark" : "secondary"} onClick={() => { setScenario(s); onDone(); }}>
            {s === "normal" ? "Com dados" : s === "vazio" ? "Conta vazia" : "Erro de carga"}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Account() {
  const { me, role, state, logout, selectCompany, api, queue } = useDemo();
  if (!me) return null;
  const others = me.companies.filter((c) => c.id !== api?.companyId);
  return (
    <div className="flex flex-col gap-2">
      <p><span className="font-semibold">{me.name}</span><br /><span className="text-sm text-muted">{role ? ROLE_LABEL[role] : ""} · {state.company.name}</span></p>
      {others.map((c) => <Button key={c.id} size="sm" onClick={() => selectCompany(c.id)}>Trocar para {c.name}</Button>)}
      {queue.length > 0 && <p className="text-sm text-warn">{queue.length} abastecimento(s) na fila continuam guardados e são enviados no próximo acesso deste usuário.</p>}
      <Button size="sm" onClick={logout}>Sair</Button>
    </div>
  );
}

export function Shell({ route, children }: { route: Route; go?: (r: Route) => void; children: ReactNode }) {
  const { state, toasts, scenario, mode, me, role, logout, online, fromCache, queue, can } = useDemo();
  const [demoOpen, setDemoOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const active = (r: Route) => route === r || (r === "maquinas" && route.startsWith("maquina-"));
  const demoUser = state.operators.find((o) => o.id === state.currentUserId);
  const nav = mode === "api" ? [...NAV, ...NAV_API.filter((n) => !n.perm || can(n.perm))] : NAV;
  const SOON = mode === "api" ? SOON_API : SOON_DEMO;

  return (
    <div className="min-h-dvh md:pl-64">
      {/* Menu lateral (computador) */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-64 bg-cab text-cab-ink flex-col">
        <div className="px-5 pt-6 pb-5"><Logo light /></div>
        <nav className="flex-1 px-3 flex flex-col gap-1" aria-label="Principal">
          {nav.map((n) => (
            <a key={n.route} href={`#${n.route}`} aria-current={active(n.route) ? "page" : undefined}
              className={cx("flex items-center gap-3 rounded-xl px-3 min-h-11 font-semibold", active(n.route) ? "bg-white/12 text-white shadow-[inset_3px_0_0_#f5b301]" : "text-cab-ink/80 hover:bg-white/6 hover:text-white")}>
              <n.icon />{n.label}
            </a>
          ))}
          {SOON.length > 0 && <p className="px-3 mt-6 mb-1 text-xs font-semibold text-cab-ink/50">Próximas fases</p>}
          {SOON.map((s) => (
            <span key={s} aria-disabled className="flex items-center justify-between px-3 min-h-9 text-cab-ink/45 text-[15px] cursor-not-allowed">
              {s}<span className="text-[11px] rounded-full border border-cab-ink/25 px-2">em breve</span>
            </span>
          ))}
        </nav>
        {mode === "api" ? (
          <div className="p-4 border-t border-white/10 text-sm flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold truncate">{me?.name}</p>
              <p className="text-cab-ink/60">{role ? ROLE_LABEL[role] : ""}</p>
              <p className="text-cab-ink/60 truncate">{state.company.name}</p>
            </div>
            <button onClick={logout} className="shrink-0 underline underline-offset-2 text-cab-ink/80 hover:text-white min-h-11">Sair</button>
          </div>
        ) : (
          <div className="p-4 border-t border-white/10 text-sm">
            <p className="font-semibold">{demoUser?.name ?? "Usuário demo"}</p>
            <p className="text-cab-ink/60">Gestora · {state.company.name}</p>
          </div>
        )}
      </aside>

      {/* Faixa de demonstração */}
      {mode === "demo" && <div className="bg-diesel text-diesel-ink text-sm font-semibold px-4 py-1.5 flex items-center justify-center gap-3 text-center">
        <span>Protótipo com dados de demonstração fictícios{scenario !== "normal" && ` · visualizando: ${scenario === "vazio" ? "conta vazia" : "erro de carga"}`}</span>
        <button onClick={() => setDemoOpen(true)} className="underline underline-offset-2 hidden md:inline">opções da demonstração</button>
      </div>}

      {/* Conexão (modo conectado) */}
      {mode === "api" && (!online || fromCache || queue.length > 0) && (
        <div role="status" className={cx("text-sm font-semibold px-4 py-1.5 text-center", online ? "bg-info-bg text-info" : "bg-warn-bg text-warn")}>
          {!online ? "Sem internet. Abastecimentos ficam guardados neste aparelho e são enviados quando a conexão voltar." : fromCache ? "Mostrando a última cópia guardada neste aparelho." : ""}
          {queue.length > 0 && <> {" "}<a href="#abastecimento" className="underline underline-offset-2">{queue.length} na fila</a></>}
        </div>
      )}

      {/* Barra superior */}
      <header className="sticky top-0 z-30 bg-paper/95 backdrop-blur border-b border-line">
        <div className="flex items-center gap-3 px-4 md:px-8 h-16 md:h-[80px]">
          <span className="md:hidden"><Logo /></span>
          <div className="hidden md:block min-w-0"><FarmTiles /></div>
        </div>
        <div className="md:hidden px-4 border-t border-line/70"><FarmTiles /></div>
      </header>

      <main className="px-4 md:px-8 py-6 pb-32 md:pb-12 max-w-[1240px]">{children}</main>

      {/* Navegação inferior (celular) */}
      <nav aria-label="Principal" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card border-t border-line pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 items-end h-[68px]">
          {[NAV[0], NAV[2]].map((n) => <MobileTab key={n.route} n={n} active={active(n.route)} />)}
          <a href="#abastecimento" aria-current={active("abastecimento") ? "page" : undefined} className="flex flex-col items-center -mt-6">
            <span className="size-16 rounded-2xl bg-diesel text-diesel-ink grid place-items-center shadow-lg shadow-black/20 border-4 border-card"><IcBomba width={28} height={28} /></span>
            <span className="text-[12px] font-bold mt-0.5 mb-1.5">Abastecer</span>
          </a>
          <MobileTab n={NAV[3]} active={active("maquinas")} />
          <button onClick={() => setMoreOpen(true)} className={cx("flex flex-col items-center justify-center gap-0.5 h-full text-[12px] font-semibold", nav.slice(4).some((n) => active(n.route)) ? "text-ink" : "text-muted")}>
            <IcMais />Mais
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Mais">
        <div className="flex flex-col gap-2">
          {nav.slice(4).map((n) => (
            <a key={n.route} href={`#${n.route}`} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-xl border border-line px-4 min-h-14 font-semibold"><n.icon />{n.label}</a>
          ))}
          {SOON.length > 0 && <p className="text-sm text-muted mt-2">{SOON.join(", ")} chegam nas próximas fases.</p>}
          <hr className="my-3 border-line" />
          {mode === "api" ? <><p className="font-bold">Conta</p><Account /></> : <><p className="font-bold">Demonstração</p><DemoPanel onDone={() => setMoreOpen(false)} /></>}
        </div>
      </Sheet>
      <Sheet open={demoOpen} onClose={() => setDemoOpen(false)} title="Demonstração">
        <DemoPanel onDone={() => setDemoOpen(false)} />
      </Sheet>

      {/* Avisos */}
      <div className="fixed z-[60] bottom-24 md:bottom-6 inset-x-4 md:left-auto md:right-6 md:w-96 flex flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cx("rounded-xl px-4 py-3 font-semibold shadow-lg flex items-center gap-2", t.tone === "ok" ? "bg-cab text-white" : "bg-bad text-white")}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

function MobileTab({ n, active }: { n: (typeof NAV)[number]; active: boolean }) {
  return (
    <a href={`#${n.route}`} aria-current={active ? "page" : undefined} className={cx("flex flex-col items-center justify-center gap-0.5 h-full text-[12px] font-semibold", active ? "text-ink" : "text-muted")}>
      <span className={cx("px-4 py-0.5 rounded-full", active && "bg-diesel/30")}><n.icon /></span>{n.label}
    </a>
  );
}

export { IcX };
