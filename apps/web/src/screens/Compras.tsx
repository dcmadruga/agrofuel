"use client";
// Compras (modo conectado): registrar a compra quando é feita e receber quando o combustível chega.
// O estoque só muda no recebimento. Compra pendente pode ser cancelada, com motivo; nada é apagado.
import { useCallback, useEffect, useState } from "react";
import { useDemo } from "@/data/store";
import { useSubmit } from "@/data/useSubmit";
import { toFormError } from "@/data/api";
import { balancesByTank } from "@/domain/stock";
import { brl, dOnly, L, nf } from "@/domain/format";
import { Button, Card, Field, Input, Select, PageHeader, Badge, Sheet, EmptyState, Segmented, Textarea } from "@/components/ui";
import { IcMais } from "@/components/icons";

interface Purchase {
  id: string; farmId: string; supplierId: string; productId: string; document: string;
  purchasedLiters: string | number; unitPrice: string | number; totalAmount: string | number; purchasedAt: string;
  status: "pendente" | "recebida" | "cancelada"; notes: string | null; cancelReason?: string | null;
  supplier: { name: string }; product: { name: string };
  receipt: { receivedLiters: string | number; receivedAt: string; tankId: string; divergenceReason: string | null } | null;
}
const STATUS = { pendente: { label: "aguardando entrega", tone: "warn" }, recebida: { label: "recebida", tone: "ok" }, cancelada: { label: "cancelada", tone: "neutral" } } as const;
const today = () => new Date().toISOString().slice(0, 10);
/** Data do formulário (AAAA-MM-DD) para ISO com fuso: meio-dia local, para não cair no dia anterior. */
const isoDay = (d: string) => (d ? new Date(`${d}T12:00:00`).toISOString() : undefined);
const num = (v: string) => { const t = v.trim(); if (!t) return undefined; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };

export function Compras() {
  const { api, can, state, farmId } = useDemo();
  const [list, setList] = useState<Purchase[] | null>(null);
  const [filter, setFilter] = useState<"pendente" | "todas">("pendente");
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<Purchase | null>(null);
  const [cancelling, setCancelling] = useState<Purchase | null>(null);
  const canBuy = can("purchase.manage"), canReceive = can("stock.receive");

  const load = useCallback(async () => {
    if (!api) return;
    try {
      const q = new URLSearchParams({ limit: "500" });
      if (farmId !== "all") q.set("farmId", farmId);
      setList(await api.get<Purchase[]>(`/purchases?${q}`)); setLoadError("");
    } catch (e) { setLoadError(e instanceof Error ? e.message : "Erro ao carregar"); }
  }, [api, farmId]);
  useEffect(() => { const id = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(id); }, [load]);

  if (!can("report.read")) return (<><PageHeader title="Compras" /><Card><EmptyState title="Sem acesso" text="Seu papel não permite ver as compras." /></Card></>);

  const shown = (list ?? []).filter((p) => filter === "todas" || p.status === "pendente");
  const pendingLiters = (list ?? []).filter((p) => p.status === "pendente").reduce((s, p) => s + Number(p.purchasedLiters), 0);
  const farmName = (id: string) => state.farms.find((f) => f.id === id)?.name ?? "—";

  return (
    <>
      <PageHeader title="Compras" subtitle="Registre a compra quando ela é feita. O estoque só aumenta quando o combustível chega e é recebido."
        actions={canBuy ? <Button variant="dark" onClick={() => setCreating(true)}><IcMais width={18} />Registrar compra</Button> : undefined} />
      {loadError && <Card className="p-4 mb-4"><p className="text-bad font-semibold">Não foi possível carregar: {loadError}</p><Button size="sm" className="mt-2" onClick={() => void load()}>Tentar de novo</Button></Card>}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="font-semibold">{list ? `${(list ?? []).filter((p) => p.status === "pendente").length} compra(s) aguardando entrega · ${L(pendingLiters)}` : ""}</p>
        <Segmented label="Filtrar compras" value={filter} onChange={setFilter} options={[{ value: "pendente", label: "Aguardando entrega" }, { value: "todas", label: "Todas" }]} />
      </div>
      {list === null ? <Card className="p-4 text-muted">Carregando…</Card> : shown.length ? (
        <div className="flex flex-col gap-3">
          {shown.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted">{dOnly(p.purchasedAt)} · {farmName(p.farmId)} · documento {p.document}</p>
                  <p className="text-lg font-bold">{L(Number(p.purchasedLiters))} de {p.product.name} · {p.supplier.name}</p>
                  <p className="text-sm">{brl(Number(p.unitPrice))}/L · total {brl(Number(p.totalAmount))}</p>
                  {p.receipt && <p className="text-sm text-muted mt-1">Recebido {L(Number(p.receipt.receivedLiters))} em {dOnly(p.receipt.receivedAt)} no {state.tanks.find((t) => t.id === p.receipt!.tankId)?.name ?? "tanque"}{p.receipt.divergenceReason ? ` · divergência: ${p.receipt.divergenceReason}` : ""}</p>}
                  {p.status === "cancelada" && p.cancelReason && <p className="text-sm text-muted mt-1">Cancelada: {p.cancelReason}</p>}
                </div>
                <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
              </div>
              {p.status === "pendente" && (canReceive || canBuy) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {canReceive && <Button size="sm" variant="primary" onClick={() => setReceiving(p)}>Receber</Button>}
                  {canBuy && <Button size="sm" variant="ghost" onClick={() => setCancelling(p)}>Cancelar compra</Button>}
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState title={filter === "pendente" ? "Nenhuma compra aguardando entrega" : "Nenhuma compra registrada"} text="Compras registradas aqui aparecem até o combustível chegar. Quem recebe confirma a quantidade e o tanque." action={canBuy ? <Button variant="dark" onClick={() => setCreating(true)}>Registrar compra</Button> : undefined} /></Card>}

      <NovaCompra open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setFilter("pendente"); void load(); }} />
      <Receber key={receiving?.id ?? "r"} p={receiving} onClose={() => setReceiving(null)} onSaved={() => { setReceiving(null); void load(); }} />
      <Cancelar key={cancelling?.id ?? "c"} p={cancelling} onClose={() => setCancelling(null)} onSaved={() => { setCancelling(null); void load(); }} />
    </>
  );
}

function NovaCompra({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { api, state, farmId, toast } = useDemo();
  const init = () => ({ farmId: farmId === "all" ? (state.farms.length === 1 ? state.farms[0].id : "") : farmId, supplierId: "", productId: state.products.length === 1 ? state.products[0].id : "", document: "", purchasedLiters: "", unitPrice: "", purchasedAt: today(), notes: "" });
  const [f, setF] = useState(init);
  const [e, setE] = useState<Record<string, string>>({});
  const set = (p: Partial<ReturnType<typeof init>>) => { setF((x) => ({ ...x, ...p })); setE((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const close = () => { setF(init()); setE({}); onClose(); };
  const { busy, submit } = useSubmit(setE);
  const liters = num(f.purchasedLiters), price = num(f.unitPrice);
  const save = () => submit(() => api!.post("/purchases", {
    farmId: f.farmId || undefined, supplierId: f.supplierId || undefined, productId: f.productId || undefined, document: f.document,
    purchasedLiters: liters, unitPrice: price, purchasedAt: isoDay(f.purchasedAt), notes: f.notes || undefined,
  }).catch((x) => toFormError(x)), () => { toast("Compra registrada. Ela fica aguardando entrega."); setF(init()); onSaved(); });
  const suppliers = (state.suppliers ?? []).filter((s) => s.active);
  return (
    <Sheet open={open} onClose={close} title="Registrar compra" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>Registrar compra</Button></>}>
      <p className="text-muted mb-4">O estoque não muda agora. Ele aumenta quando o combustível chegar e for recebido.</p>
      {e._ && <p className="text-bad font-semibold mb-3" role="alert">{e._}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Propriedade" required htmlFor="pf" error={e.farmId}><Select id="pf" value={f.farmId} onChange={(x) => set({ farmId: x.target.value })} error={e.farmId}><option value="">Selecione</option>{state.farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Fornecedor" required htmlFor="ps" error={e.supplierId} hint={suppliers.length ? undefined : "Cadastre fornecedores em Cadastros."}><Select id="ps" value={f.supplierId} onChange={(x) => set({ supplierId: x.target.value })} error={e.supplierId}><option value="">Selecione</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Combustível" required htmlFor="pp" error={e.productId}><Select id="pp" value={f.productId} onChange={(x) => set({ productId: x.target.value })} error={e.productId}><option value="">Selecione</option>{state.products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Nota ou pedido" required htmlFor="pd" error={e.document}><Input id="pd" value={f.document} onChange={(x) => set({ document: x.target.value })} error={e.document} placeholder="Ex.: NF 12345" /></Field>
        <Field label="Litros comprados" required htmlFor="pl" error={e.purchasedLiters}><Input id="pl" inputMode="decimal" value={f.purchasedLiters} onChange={(x) => set({ purchasedLiters: x.target.value })} error={e.purchasedLiters} /></Field>
        <Field label="Preço por litro (R$)" required htmlFor="pu" error={e.unitPrice} hint={liters && price ? `Total ${brl(liters * price)}` : undefined}><Input id="pu" inputMode="decimal" value={f.unitPrice} onChange={(x) => set({ unitPrice: x.target.value })} error={e.unitPrice} /></Field>
        <Field label="Data da compra" required htmlFor="pa" error={e.purchasedAt}><Input id="pa" type="date" max={today()} value={f.purchasedAt} onChange={(x) => set({ purchasedAt: x.target.value })} error={e.purchasedAt} /></Field>
        <Field label="Observação" htmlFor="pn"><Input id="pn" value={f.notes} onChange={(x) => set({ notes: x.target.value })} /></Field>
      </div>
    </Sheet>
  );
}

function Receber({ p, onClose, onSaved }: { p: Purchase | null; onClose: () => void; onSaved: () => void }) {
  const { api, state, toast, reload } = useDemo();
  const tanks = p ? state.tanks.filter((t) => t.farmId === p.farmId && t.productId === p.productId) : [];
  const bal = balancesByTank(state);
  const [f, setF] = useState({ tankId: tanks.length === 1 ? tanks[0].id : "", receivedLiters: p ? nf(Number(p.purchasedLiters), 2) : "", receivedAt: today(), divergenceReason: "" });
  const [e, setE] = useState<Record<string, string>>({});
  const set = (x: Partial<typeof f>) => { setF((o) => ({ ...o, ...x })); setE({}); };
  const { busy, submit } = useSubmit(setE);
  const received = num(f.receivedLiters);
  const diverges = !!p && received !== undefined && Math.abs(received - Number(p.purchasedLiters)) > 0.001;
  const save = () => submit(() => api!.post(`/purchases/${p!.id}/receive`, {
    tankId: f.tankId || undefined, receivedLiters: received, receivedAt: isoDay(f.receivedAt), divergenceReason: f.divergenceReason || undefined,
  }).catch((x) => toFormError(x)), () => { toast(`Recebido: ${L(received ?? 0)} entraram no estoque.`); void reload(); onSaved(); });
  return (
    <Sheet open={!!p} onClose={onClose} title="Receber combustível" footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>Confirmar recebimento</Button></>}>
      {p && <>
        <p className="text-muted mb-4">{L(Number(p.purchasedLiters))} de {p.product.name} comprados de {p.supplier.name} (documento {p.document}). Confira a quantidade que chegou.</p>
        {e._ && <p className="text-bad font-semibold mb-3" role="alert">{e._}</p>}
        <div className="flex flex-col gap-4">
          <Field label="Tanque" required htmlFor="rt" error={e.tankId} hint={tanks.length ? undefined : "Nenhum tanque desta propriedade com este combustível."}>
            <Select id="rt" value={f.tankId} onChange={(x) => set({ tankId: x.target.value })} error={e.tankId}><option value="">Selecione</option>{tanks.map((t) => <option key={t.id} value={t.id}>{t.name} · {L(bal[t.id] ?? 0)} de {L(t.capacity)}</option>)}</Select>
          </Field>
          <Field label="Litros recebidos" required htmlFor="rl" error={e.receivedLiters}><Input id="rl" inputMode="decimal" value={f.receivedLiters} onChange={(x) => set({ receivedLiters: x.target.value })} error={e.receivedLiters} /></Field>
          <Field label="Data do recebimento" required htmlFor="ra" error={e.receivedAt}><Input id="ra" type="date" max={today()} value={f.receivedAt} onChange={(x) => set({ receivedAt: x.target.value })} error={e.receivedAt} /></Field>
          {(diverges || e.divergenceReason) && <Field label="Motivo da diferença" required htmlFor="rd" error={e.divergenceReason} hint="A quantidade recebida é diferente da comprada."><Textarea id="rd" value={f.divergenceReason} onChange={(x) => set({ divergenceReason: x.target.value })} error={e.divergenceReason} /></Field>}
        </div>
      </>}
    </Sheet>
  );
}

function Cancelar({ p, onClose, onSaved }: { p: Purchase | null; onClose: () => void; onSaved: () => void }) {
  const { api, toast } = useDemo();
  const [reason, setReason] = useState("");
  const [e, setE] = useState<Record<string, string>>({});
  const { busy, submit } = useSubmit(setE);
  const save = () => submit(() => api!.post(`/purchases/${p!.id}/cancel`, { reason }).catch((x) => toFormError(x)), () => { toast("Compra cancelada."); onSaved(); });
  return (
    <Sheet open={!!p} onClose={onClose} title="Cancelar compra" footer={<><Button onClick={onClose}>Voltar</Button><Button variant="danger" onClick={save} disabled={busy}>Cancelar compra</Button></>}>
      {p && <>
        <p className="text-muted mb-4">{L(Number(p.purchasedLiters))} de {p.supplier.name} (documento {p.document}). A compra fica no histórico como cancelada.</p>
        {e._ && <p className="text-bad font-semibold mb-3" role="alert">{e._}</p>}
        <Field label="Motivo" required htmlFor="cr" error={e.reason}><Textarea id="cr" value={reason} onChange={(x) => { setReason(x.target.value); setE({}); }} error={e.reason} /></Field>
      </>}
    </Sheet>
  );
}
