"use client";
import { useMemo, useState } from "react";
import { useDemo, useScoped } from "@/data/store";
import { farmSettings } from "@/data/commands";
import { useSubmit } from "@/data/useSubmit";
import type { InsufficientBalancePolicy } from "@/domain/types";
import { balancesByTank, statement, movementLabel } from "@/domain/stock";
import { L, nf, dt, daysAgo, brl } from "@/domain/format";
import type { MovementType, InventoryCount } from "@/domain/types";
import { Button, Card, Field, Input, Select, Textarea, PageHeader, Badge, Sheet, EmptyState, Level, cx } from "@/components/ui";
import { IcEntrada, IcTransfer, IcRegua, IcTanque, IcEngrenagem } from "@/components/icons";

const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
type Dlg = null | "entrada" | "transferencia" | "inventario" | "regras";

export function Estoque() {
  const { state, can, mode } = useDemo();
  const sc = useScoped();
  const bal = useMemo(() => balancesByTank(state), [state]);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [tankId, setTankId] = useState("");
  const [type, setType] = useState("");
  const [period, setPeriod] = useState("30");
  const [limit, setLimit] = useState(30);

  const selTank = sc.tanks.find((t) => t.id === tankId);
  const rows = useMemo(() => {
    const from = period === "all" ? "" : daysAgo(+period);
    const base = selTank ? statement(state.movements, selTank.id) : [...sc.movements].sort((a, b) => b.at.localeCompare(a.at)).map((m) => ({ ...m, balanceAfter: null as number | null }));
    return base.filter((m) => m.at >= from && (!type || m.type.startsWith(type)));
  }, [state.movements, sc.movements, selTank, type, period]);

  if (!sc.tanks.length) {
    return <><PageHeader title="Estoque" /><Card><EmptyState icon={<IcTanque />} title="Nenhum tanque cadastrado" text={mode === "api" ? "Cadastre produtos, tanques e bombas em Cadastros para começar a registrar o estoque." : "Na conta de demonstração com dados, há três tanques prontos para testar."} action={mode === "api" && can("catalog.manage") ? <Button variant="dark" onClick={() => { window.location.hash = "cadastros"; }}>Ir para Cadastros</Button> : undefined} /></Card></>;
  }

  return (
    <>
      <PageHeader title="Estoque" subtitle="Saldo sempre calculado pelas movimentações. Nada é editado diretamente."
        actions={<>
          {can("stock.receive") && <Button variant="dark" onClick={() => setDlg("entrada")}><IcEntrada width={18} />Recebimento</Button>}
          {can("stock.transfer") && <Button onClick={() => setDlg("transferencia")}><IcTransfer width={18} />Transferência</Button>}
          {can("stock.inventory") && <Button onClick={() => setDlg("inventario")}><IcRegua width={18} />Inventário</Button>}
          {can("farm.settings") && <Button variant="ghost" onClick={() => setDlg("regras")}><IcEngrenagem width={18} />Regras</Button>}
        </>} />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {sc.tanks.map((t) => {
          const b = bal[t.id] ?? 0;
          const lastInv = sc.inventories.filter((i) => i.tankId === t.id).sort((x, y) => y.at.localeCompare(x.at))[0];
          return (
            <Card key={t.id} className={cx("p-5", tankId === t.id && "ring-2 ring-cab")}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-lg">{t.name}</p>
                  <p className="text-sm text-muted">{state.products.find((p) => p.id === t.productId)?.name} · {t.location} · {state.farms.find((f) => f.id === t.farmId)?.name}</p>
                </div>
                {b < 0 ? <Badge tone="bad">saldo negativo</Badge> : b < t.minLevel ? <Badge tone="bad">abaixo do mínimo</Badge> : <Badge tone="ok">normal</Badge>}
              </div>
              <p className={cx("tnum text-[34px] font-extrabold leading-none mt-4", b < 0 && "text-bad")}>{nf(b)}<span className="text-lg text-muted font-bold"> L</span></p>
              <p className="text-sm text-muted mb-3">de {nf(t.capacity)} L · mínimo {nf(t.minLevel)} L · livre {nf(t.capacity - b)} L</p>
              <Level value={b} capacity={t.capacity} min={t.minLevel} />
              <div className="flex items-center justify-between mt-4 gap-2">
                <p className="text-xs text-muted">{lastInv ? `Último inventário: ${dt(lastInv.at)}` : "Sem inventário"}</p>
                <Button size="sm" variant={tankId === t.id ? "dark" : "secondary"} onClick={() => setTankId(tankId === t.id ? "" : t.id)}>{tankId === t.id ? "Ver todos" : "Ver extrato"}</Button>
              </div>
            </Card>
          );
        })}
      </div>

      <h2 className="text-xl font-bold mt-8 mb-3">Livro de movimentações{selTank && ` · ${selTank.name}`}</h2>
      <Card className="p-4 mb-3">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
          <Field label="Tanque" htmlFor="et"><Select id="et" value={tankId} onChange={(e) => setTankId(e.target.value)}><option value="">Todos</option>{sc.tanks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="Tipo" htmlFor="ety"><Select id="ety" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos</option><option value="entrada">Entradas</option><option value="saida">Saídas por abastecimento</option><option value="transferencia">Transferências</option><option value="ajuste">Ajustes</option><option value="estorno">Estornos</option>
          </Select></Field>
          <Field label="Período" htmlFor="ep"><Select id="ep" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="all">Tudo</option></Select></Field>
          <Button variant="ghost" onClick={() => { setTankId(""); setType(""); setPeriod("30"); }}>Limpar filtros</Button>
        </div>
      </Card>
      <Card className="overflow-x-auto">
        {rows.length ? (
          <>
            <table className="w-full text-[15px] min-w-[640px]">
              <thead className="bg-paper text-left text-sm text-muted">
                <tr><th className="p-3">Data</th><th className="p-3">Movimento</th><th className="p-3">Tanque</th><th className="p-3">Referência / motivo</th><th className="p-3 text-right">Litros</th>{selTank && <th className="p-3 text-right">Saldo após</th>}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, limit).map((m) => (
                  <tr key={m.id}>
                    <td className="p-3 whitespace-nowrap">{dt(m.at)}</td>
                    <td className="p-3"><Badge tone={toneOf(m.type)}>{movementLabel[m.type]}</Badge></td>
                    <td className="p-3">{state.tanks.find((t) => t.id === m.tankId)?.name}</td>
                    <td className="p-3 text-sm text-muted max-w-[22rem]">{refText(m)}</td>
                    <td className={cx("p-3 text-right tnum font-bold whitespace-nowrap", m.liters >= 0 ? "text-ok" : "text-ink")}>{m.liters >= 0 ? "+" : "−"}{nf(Math.abs(m.liters), 1)}</td>
                    {selTank && <td className="p-3 text-right tnum">{m.balanceAfter != null ? nf(m.balanceAfter, 1) : ""}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > limit && <div className="p-3 border-t border-line text-center"><Button variant="ghost" onClick={() => setLimit((l) => l + 30)}>Mostrar mais ({rows.length - limit} restantes)</Button></div>}
          </>
        ) : <EmptyState title="Nenhuma movimentação" text="Não há movimentações para os filtros escolhidos." />}
      </Card>
      {selTank && <p className="text-sm text-muted mt-2">O saldo após cada linha é a soma acumulada das movimentações, do primeiro registro até ela. É assim que o histórico explica o saldo atual.</p>}

      <EntradaDlg key={"e" + tankId} open={dlg === "entrada"} onClose={() => setDlg(null)} defaultTank={tankId} />
      <TransferDlg open={dlg === "transferencia"} onClose={() => setDlg(null)} />
      <RegrasDlg open={dlg === "regras"} onClose={() => setDlg(null)} />
      <InventarioDlg key={"i" + tankId} open={dlg === "inventario"} onClose={() => setDlg(null)} defaultTank={tankId} />
    </>
  );

  function refText(m: (typeof rows)[number]) {
    if (m.ref.kind === "abastecimento") {
      const r = state.refuelings.find((x) => x.id === m.ref.id);
      const mc = state.machines.find((x) => x.id === r?.machineId);
      return `${mc?.code ?? ""} ${mc?.name ?? ""}${r?.status === "estornado" ? " (estornado depois)" : ""}`;
    }
    if (m.ref.kind === "recebimento") { const r = state.receipts.find((x) => x.id === m.ref.id); return r ? `${r.supplier} · ${r.document}${r.divergenceReason ? " · divergência justificada" : ""}` : ""; }
    if (m.ref.kind === "transferencia") { const t = state.transfers.find((x) => x.id === m.ref.id); const other = state.tanks.find((x) => x.id === (m.liters < 0 ? t?.toTankId : t?.fromTankId)); return `${m.liters < 0 ? "Para" : "De"} ${other?.name ?? ""}`; }
    if (m.ref.kind === "historico") return "Soma das movimentações mais antigas, que não foram carregadas nesta tela";
    return m.reason ?? "";
  }
}

const toneOf = (t: MovementType) => (t === "entrada_recebimento" || t === "ajuste_positivo" ? "ok" : t === "estorno" ? "info" : t.startsWith("ajuste") ? "warn" : t.startsWith("transfer") ? "neutral" : "neutral");

function useForm<T extends Record<string, string | boolean>>(init: T) {
  const [f, setF] = useState(init);
  const [e, setE] = useState<Record<string, string>>({});
  return { f, e, setE, set: (p: Partial<T>) => { setF((x) => ({ ...x, ...p })); setE((old) => { const n = { ...old }; for (const k of Object.keys(p)) delete n[k]; return n; }); }, reset: () => { setF(init); setE({}); } };
}

function EntradaDlg({ open, onClose, defaultTank }: { open: boolean; onClose: () => void; defaultTank: string }) {
  const { state, actions, toast } = useDemo();
  const sc = useScoped();
  const { f, e, set, setE, reset } = useForm({ tankId: defaultTank, supplier: "", document: "", purchased: "", received: "", price: "", reason: "" });
  const { busy, submit } = useSubmit(setE);
  const p = num(f.purchased), r = num(f.received), pr = num(f.price);
  const close = () => { reset(); onClose(); };
  const registered = state.suppliers; // modo conectado: fornecedor cadastrado
  const save = () => submit(
    () => actions.addReceipt({
      tankId: f.tankId, supplier: registered ? registered.find((x) => x.id === f.supplier)?.name ?? "" : f.supplier, supplierId: registered ? f.supplier : undefined,
      document: f.document, purchasedLiters: p, receivedLiters: r, unitPrice: pr, divergenceReason: f.reason,
    }),
    () => { toast("Recebimento confirmado e entrada lançada no estoque."); close(); },
  );
  const suppliers = [...new Set(state.receipts.map((x) => x.supplier))];
  return (
    <Sheet open={open} onClose={close} title="Registrar recebimento" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{busy ? "Gravando…" : "Confirmar recebimento"}</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Tanque de destino" required htmlFor="rt" error={e.tankId}><Select id="rt" value={f.tankId} onChange={(x) => set({ tankId: x.target.value })} error={e.tankId}><option value="">Selecione</option>{sc.tanks.map((t) => <option key={t.id} value={t.id}>{t.name} ({state.products.find((p) => p.id === t.productId)?.name})</option>)}</Select></Field>
        <Field label="Fornecedor" required htmlFor="rf" error={e.supplier} hint={registered && !registered.some((x) => x.active) ? "Nenhum fornecedor cadastrado: cadastre em Cadastros." : undefined}>
          {registered
            ? <Select id="rf" value={f.supplier} onChange={(x) => set({ supplier: x.target.value })} error={e.supplier}><option value="">Selecione</option>{registered.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
            : <><Input id="rf" list="sup" value={f.supplier} onChange={(x) => set({ supplier: x.target.value })} error={e.supplier} /><datalist id="sup">{suppliers.map((s) => <option key={s} value={s} />)}</datalist></>}
        </Field>
        <Field label="Documento" required htmlFor="rd" error={e.document} hint="Número da NF-e ou outro documento"><Input id="rd" value={f.document} onChange={(x) => set({ document: x.target.value })} error={e.document} /></Field>
        <Field label="Preço por litro (R$)" required htmlFor="rp" error={e.unitPrice}><Input id="rp" inputMode="decimal" value={f.price} onChange={(x) => set({ price: x.target.value })} error={e.unitPrice} placeholder="6,10" /></Field>
        <Field label="Litros comprados" required htmlFor="rc" error={e.purchasedLiters}><Input id="rc" inputMode="decimal" value={f.purchased} onChange={(x) => set({ purchased: x.target.value })} error={e.purchasedLiters} /></Field>
        <Field label="Litros recebidos (medidos)" required htmlFor="rr" error={e.receivedLiters}><Input id="rr" inputMode="decimal" value={f.received} onChange={(x) => set({ received: x.target.value })} error={e.receivedLiters} /></Field>
      </div>
      {p != null && r != null && p !== r && (
        <div className="mt-4"><Field label={`Justificativa da divergência (${nf(r - p, 1)} L)`} required htmlFor="rj" error={e.divergenceReason}><Textarea id="rj" value={f.reason} onChange={(x) => set({ reason: x.target.value })} error={e.divergenceReason} /></Field></div>
      )}
      {r != null && pr != null && r > 0 && pr > 0 && <p className="mt-4 text-muted">Valor total: <span className="font-bold text-ink">{brl(r * pr)}</span>. A entrada no estoque é gerada só ao confirmar.</p>}
    </Sheet>
  );
}

function TransferDlg({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, actions, toast } = useDemo();
  const sc = useScoped();
  const bal = balancesByTank(state);
  const { f, e, set, setE, reset } = useForm({ from: "", to: "", liters: "", reason: "" });
  const { busy, submit } = useSubmit(setE);
  const close = () => { reset(); onClose(); };
  const save = () => submit(
    () => actions.addTransfer({ fromTankId: f.from, toTankId: f.to, liters: num(f.liters), reason: f.reason }),
    () => { toast("Transferência registrada: saída e entrada vinculadas."); close(); },
  );
  return (
    <Sheet open={open} onClose={close} title="Transferência entre tanques" footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{busy ? "Gravando…" : "Registrar transferência"}</Button></>}>
      <div className="flex flex-col gap-4">
        <Field label="Origem" required htmlFor="tf" error={e.fromTankId}><Select id="tf" value={f.from} onChange={(x) => set({ from: x.target.value })} error={e.fromTankId}><option value="">Selecione</option>{sc.tanks.map((t) => <option key={t.id} value={t.id}>{t.name} · {L(bal[t.id])}</option>)}</Select></Field>
        <Field label="Destino" required htmlFor="tt" error={e.toTankId}><Select id="tt" value={f.to} onChange={(x) => set({ to: x.target.value })} error={e.toTankId}><option value="">Selecione</option>{sc.tanks.map((t) => <option key={t.id} value={t.id}>{t.name} · livre {L(t.capacity - bal[t.id])}</option>)}</Select></Field>
        <Field label="Litros" required htmlFor="tl" error={e.liters}><Input id="tl" inputMode="decimal" value={f.liters} onChange={(x) => set({ liters: x.target.value })} error={e.liters} /></Field>
        <Field label="Motivo (opcional)" htmlFor="tm"><Input id="tm" value={f.reason} onChange={(x) => set({ reason: x.target.value })} /></Field>
      </div>
    </Sheet>
  );
}

function RegrasDlg({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, actions, toast } = useDemo();
  const sc = useScoped();
  const [draft, setDraft] = useState<Record<string, InsufficientBalancePolicy>>({});
  const { busy, submit } = useSubmit(() => {});
  const value = (farmId: string) => draft[farmId] ?? farmSettings(state, farmId).insufficientBalance;
  const close = () => { setDraft({}); onClose(); };
  const save = () => submit(() => actions.setFarmPolicies(draft), () => { toast("Regras de estoque salvas."); close(); });
  return (
    <Sheet open={open} onClose={close} title="Regras de estoque" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar regras"}</Button></>}>
      <p className="text-muted mb-4">Defina, por propriedade, o que acontece quando um abastecimento pede mais do que o saldo calculado do tanque. Toda mudança fica na auditoria.</p>
      <div className="flex flex-col gap-5">
        {sc.farms.map((farm) => (
          <fieldset key={farm.id} className="rounded-xl border border-line p-4">
            <legend className="px-1 font-bold">{farm.name}</legend>
            <div className="flex flex-col gap-2 mt-1" role="radiogroup" aria-label={`Saldo insuficiente em ${farm.name}`}>
              {([
                ["bloquear", "Bloquear", "O abastecimento não é registrado enquanto não houver saldo."],
                ["liberar_com_justificativa", "Liberar com justificativa", "Permite registrar acima do saldo, com motivo obrigatório. O saldo fica negativo e gera alerta até o recebimento ou inventário."],
              ] as const).map(([v, label, text]) => (
                <label key={v} className={cx("flex gap-3 rounded-xl border-2 p-3 cursor-pointer", value(farm.id) === v ? "border-cab bg-paper" : "border-line")}>
                  <input type="radio" name={`pol-${farm.id}`} value={v} checked={value(farm.id) === v} onChange={() => setDraft((d) => ({ ...d, [farm.id]: v }))} className="mt-1 size-5 accent-[#143423]" />
                  <span><span className="font-semibold block">{label}</span><span className="text-sm text-muted">{text}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </Sheet>
  );
}

function InventarioDlg({ open, onClose, defaultTank }: { open: boolean; onClose: () => void; defaultTank: string }) {
  const { state, actions, toast, can } = useDemo();
  const sc = useScoped();
  const bal = balancesByTank(state);
  const { f, e, set, setE, reset } = useForm({ tankId: defaultTank, measured: "", method: "regua", adjust: false as boolean, reason: "" });
  const { busy, submit } = useSubmit(setE);
  const m = num(f.measured);
  const calc = f.tankId ? bal[f.tankId] : null;
  const diff = m != null && calc != null ? m - calc : null;
  const pct = diff != null && calc ? (diff / calc) * 100 : null;
  const close = () => { reset(); onClose(); };
  const save = () => submit(
    () => actions.addInventory({ tankId: f.tankId, measured: m, method: f.method as InventoryCount["method"], adjust: f.adjust, reason: f.reason }),
    () => { toast(f.adjust && diff ? "Inventário e ajuste registrados." : "Inventário registrado."); close(); },
  );
  return (
    <Sheet open={open} onClose={close} title="Inventário / medição física" footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{busy ? "Gravando…" : "Registrar inventário"}</Button></>}>
      <div className="flex flex-col gap-4">
        <Field label="Tanque" required htmlFor="it" error={e.tankId}><Select id="it" value={f.tankId} onChange={(x) => set({ tankId: x.target.value })} error={e.tankId}><option value="">Selecione</option>{sc.tanks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Volume medido (L)" required htmlFor="im" error={e.measured}><Input id="im" inputMode="decimal" value={f.measured} onChange={(x) => set({ measured: x.target.value })} error={e.measured} /></Field>
          <Field label="Método" htmlFor="ime"><Select id="ime" value={f.method} onChange={(x) => set({ method: x.target.value })}><option value="regua">Régua</option><option value="sensor">Sensor de nível</option><option value="visual">Visor</option></Select></Field>
        </div>
        {calc != null && (
          <div className="rounded-xl bg-paper p-4 grid grid-cols-3 gap-2 text-center">
            <div><p className="text-sm text-muted">Calculado</p><p className="tnum font-bold">{L(calc)}</p></div>
            <div><p className="text-sm text-muted">Medido</p><p className="tnum font-bold">{m != null ? L(m) : "—"}</p></div>
            <div><p className="text-sm text-muted">Diferença</p><p className={cx("tnum font-bold", pct != null && Math.abs(pct) > 0.5 && "text-bad")}>{diff != null ? `${nf(diff, 1)} L (${nf(pct ?? 0, 2)}%)` : "—"}</p></div>
          </div>
        )}
        {!can("stock.adjust") && <p className="text-sm text-muted">A medição fica registrada com a diferença. Transformar a diferença em ajuste de estoque é feito por gestor ou administrador.</p>}
        {can("stock.adjust") && <label className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" checked={f.adjust} onChange={(x) => set({ adjust: x.target.checked })} className="size-6 accent-[#143423]" />
          <span className="font-semibold">Gerar ajuste de estoque com a diferença</span>
        </label>}
        {f.adjust && <Field label="Motivo do ajuste" required htmlFor="ir" error={e.reason} hint="O ajuste fica vinculado a este inventário na auditoria."><Textarea id="ir" value={f.reason} onChange={(x) => set({ reason: x.target.value })} error={e.reason} /></Field>}
      </div>
    </Sheet>
  );
}
