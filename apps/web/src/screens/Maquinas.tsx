"use client";
import { useMemo, useState } from "react";
import { useDemo, useScoped } from "@/data/store";
import { useSubmit } from "@/data/useSubmit";
import { lastMeter, machineIntervals, summarize, rateUnit, meterUnit } from "@/domain/consumption";
import { L, nf, dt, dOnly } from "@/domain/format";
import type { ID, Machine, MachineType, MeterType } from "@/domain/types";
import { Button, Card, Field, Input, Select, Textarea, PageHeader, Badge, Sheet, EmptyState, cx } from "@/components/ui";
import { IcMais, IcTrator, IcBusca, IcVoltar, IcSeta } from "@/components/icons";
import type { Route } from "@/components/router";

export const typeLabel: Record<MachineType, string> = { trator: "Trator", colheitadeira: "Colheitadeira", pulverizador: "Pulverizador", caminhao: "Caminhão", utilitario: "Utilitário", outro: "Outro" };
const meterLabel: Record<MeterType, string> = { horimetro: "Horímetro", hodometro: "Hodômetro", nenhum: "Sem medidor" };

export function Maquinas({ go }: { go: (r: Route) => void }) {
  const { state, can } = useDemo();
  const sc = useScoped();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("ativas");
  const [creating, setCreating] = useState(false);

  const list = sc.machines.filter((m) =>
    (!q || `${m.code} ${m.name} ${m.brand} ${m.model}`.toLowerCase().includes(q.toLowerCase())) &&
    (!type || m.type === type) && (status === "todas" || (status === "ativas" ? m.active : !m.active)));

  return (
    <>
      <PageHeader title="Máquinas" subtitle={`${sc.machines.filter((m) => m.active).length} ativas · ${sc.machines.length} cadastradas`} actions={can("catalog.manage") ? <Button variant="dark" onClick={() => setCreating(true)}><IcMais width={18} />Nova máquina</Button> : undefined} />
      <Card className="p-4 mb-4">
        <div className="grid grid-cols-2 md:grid-cols-[1fr_12rem_12rem] gap-3">
          <label className="relative col-span-2 md:col-span-1">
            <span className="sr-only">Buscar</span>
            <IcBusca className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" width={20} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código, nome, marca" className="pl-10" />
          </label>
          <Select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(typeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}><option value="ativas">Ativas</option><option value="inativas">Inativas</option><option value="todas">Todas</option></Select>
        </div>
      </Card>

      {list.length ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {list.map((m) => {
            const lm = lastMeter(m, state.refuelings);
            const lastR = state.refuelings.filter((r) => r.machineId === m.id && r.status === "confirmado").sort((a, b) => b.at.localeCompare(a.at))[0];
            return (
              <a key={m.id} href={`#maquina-${m.id}`} className="block">
                <Card className="p-4 hover:border-muted h-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-muted">{typeLabel[m.type]} · {state.farms.find((f) => f.id === m.farmId)?.name}</p>
                      <p className="text-lg font-extrabold leading-tight truncate">{m.code} · {m.name}</p>
                      <p className="text-sm text-muted truncate">{[m.brand, m.model, m.year].filter(Boolean).join(" · ")}</p>
                    </div>
                    {!m.active ? <Badge>inativa</Badge> : <IcSeta className="text-muted shrink-0" />}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-4 text-sm">
                    <div><p className="text-muted">{meterLabel[m.meterType]}</p><p className="tnum font-bold text-base">{m.meterType === "nenhum" ? "—" : `${nf(lm, 1)} ${meterUnit(m)}`}</p></div>
                    <div><p className="text-muted">Último abastecimento</p><p className="font-bold text-base">{lastR ? `${L(lastR.liters)} · ${dOnly(lastR.at).slice(0, 5)}` : "—"}</p></div>
                  </div>
                </Card>
              </a>
            );
          })}
        </div>
      ) : (
        <Card><EmptyState icon={<IcTrator />} title={sc.machines.length ? "Nenhuma máquina encontrada" : "Nenhuma máquina cadastrada"} text={sc.machines.length ? "Tente outra busca ou mude os filtros." : "Cadastre tratores, colheitadeiras, caminhões e outros equipamentos para registrar abastecimentos."}
          action={sc.machines.length ? <Button onClick={() => { setQ(""); setType(""); setStatus("todas"); }}>Limpar filtros</Button> : can("catalog.manage") ? <Button variant="dark" onClick={() => setCreating(true)}>Cadastrar máquina</Button> : undefined} /></Card>
      )}
      <NovaMaquina open={creating} onClose={() => setCreating(false)} onCreated={(id) => go(`maquina-${id}`)} />
    </>
  );
}

function NovaMaquina({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: ID) => void }) {
  const { state, actions, toast, farmId } = useDemo();
  const init = { code: "", name: "", type: "", brand: "", model: "", year: "", farmId: farmId === "all" ? "" : farmId, productId: "", meterType: "", tankCapacity: "", initialMeter: "", notes: "" };
  const [f, setF] = useState(init);
  const [e, setE] = useState<Record<string, string>>({});
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setE((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const n = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));
  const close = () => { setF(init); setE({}); onClose(); };
  const { busy, submit } = useSubmit(setE);
  const save = () => submit(
    () => actions.addMachine({ ...f, type: (f.type || undefined) as MachineType, meterType: (f.meterType || undefined) as MeterType, year: n(f.year), tankCapacity: n(f.tankCapacity), initialMeter: n(f.initialMeter) } as Partial<Machine>),
    (id) => { toast("Máquina cadastrada."); close(); onCreated(id); },
  );
  return (
    <Sheet open={open} onClose={close} title="Nova máquina" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar máquina"}</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Código interno" required htmlFor="nc" error={e.code} hint="Ex.: T04"><Input id="nc" value={f.code} onChange={(x) => set({ code: x.target.value })} error={e.code} /></Field>
        <Field label="Identificação" required htmlFor="nn" error={e.name}><Input id="nn" value={f.name} onChange={(x) => set({ name: x.target.value })} error={e.name} placeholder="Ex.: Trator 8R" /></Field>
        <Field label="Tipo" required htmlFor="nt" error={e.type}><Select id="nt" value={f.type} onChange={(x) => set({ type: x.target.value })} error={e.type}><option value="">Selecione</option>{Object.entries(typeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Propriedade" required htmlFor="nf" error={e.farmId}><Select id="nf" value={f.farmId} onChange={(x) => set({ farmId: x.target.value })} error={e.farmId}><option value="">Selecione</option>{state.farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Marca" htmlFor="nb"><Input id="nb" value={f.brand} onChange={(x) => set({ brand: x.target.value })} /></Field>
        <Field label="Modelo" htmlFor="nm"><Input id="nm" value={f.model} onChange={(x) => set({ model: x.target.value })} /></Field>
        <Field label="Ano" htmlFor="ny" error={e.year}><Input id="ny" inputMode="numeric" value={f.year} onChange={(x) => set({ year: x.target.value })} error={e.year} /></Field>
        <Field label="Combustível" required htmlFor="np" error={e.productId}><Select id="np" value={f.productId} onChange={(x) => set({ productId: x.target.value })} error={e.productId}><option value="">Selecione</option>{state.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Capacidade do tanque (L)" required htmlFor="nk" error={e.tankCapacity}><Input id="nk" inputMode="decimal" value={f.tankCapacity} onChange={(x) => set({ tankCapacity: x.target.value })} error={e.tankCapacity} /></Field>
        <Field label="Tipo de medidor" required htmlFor="nme" error={e.meterType}><Select id="nme" value={f.meterType} onChange={(x) => set({ meterType: x.target.value })} error={e.meterType}><option value="">Selecione</option><option value="horimetro">Horímetro (horas)</option><option value="hodometro">Hodômetro (km)</option><option value="nenhum">Não se aplica</option></Select></Field>
        {f.meterType && f.meterType !== "nenhum" && <Field label={`Leitura atual (${f.meterType === "hodometro" ? "km" : "h"})`} required htmlFor="ni" error={e.initialMeter}><Input id="ni" inputMode="decimal" value={f.initialMeter} onChange={(x) => set({ initialMeter: x.target.value })} error={e.initialMeter} /></Field>}
        <div className="sm:col-span-2"><Field label="Observações" htmlFor="no"><Textarea id="no" value={f.notes} onChange={(x) => set({ notes: x.target.value })} /></Field></div>
      </div>
    </Sheet>
  );
}

export function MaquinaDetalhe({ id }: { id: ID }) {
  const { state, actions, toast, can } = useDemo();
  const { busy, submit } = useSubmit(() => {});
  const setActive = (active: boolean) => submit(() => actions.setMachineActive(id, active), () => { setConfirmOff(false); toast(active ? "Máquina reativada." : "Máquina inativada."); });
  const m = state.machines.find((x) => x.id === id);
  const [confirmOff, setConfirmOff] = useState(false);
  const data = useMemo(() => {
    if (!m) return null;
    const refs = state.refuelings.filter((r) => r.machineId === m.id).sort((a, b) => b.at.localeCompare(a.at));
    const intervals = machineIntervals(m, state.refuelings);
    const sum = summarize(m, intervals);
    const readings = refs.filter((r) => r.status === "confirmado" && r.meter != null).map((r) => ({ at: r.at, value: r.meter as number, source: "Abastecimento manual", by: state.operators.find((o) => o.id === r.operatorId)?.name, just: r.meterJustification }));
    readings.push({ at: m.createdAt, value: m.initialMeter, source: "Leitura inicial do cadastro", by: undefined, just: undefined });
    return { refs, intervals, sum, readings };
  }, [m, state]);

  if (!m || !data) {
    return <Card><EmptyState title="Máquina não encontrada" text="Ela pode ter sido criada em outra sessão, ou pertencer a uma propriedade a que você não tem acesso." action={<a className="font-semibold text-info" href="#maquinas">Voltar para Máquinas</a>} /></Card>;
  }
  const total = data.refs.filter((r) => r.status === "confirmado").reduce((s, r) => s + r.liters, 0);
  return (
    <>
      <a href="#maquinas" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink mb-3 min-h-11"><IcVoltar width={18} />Máquinas</a>
      <PageHeader title={`${m.code} · ${m.name}`} subtitle={`${typeLabel[m.type]} · ${[m.brand, m.model, m.year].filter(Boolean).join(" ")} · ${state.farms.find((f) => f.id === m.farmId)?.name}`}
        actions={<>
          {m.active ? <Badge tone="ok">ativa</Badge> : <Badge>inativa</Badge>}
          {can("catalog.manage") && <Button size="sm" disabled={busy} onClick={() => (m.active ? setConfirmOff(true) : setActive(true))}>{m.active ? "Inativar" : "Reativar"}</Button>}
          {m.active && <Button size="sm" variant="primary" onClick={() => { window.location.hash = "abastecimento"; }}>Abastecer</Button>}
        </>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-sm text-muted font-semibold">{meterLabel[m.meterType]}</p><p className="tnum text-2xl font-extrabold">{m.meterType === "nenhum" ? "—" : `${nf(lastMeter(m, state.refuelings), 1)} ${meterUnit(m)}`}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted font-semibold">Consumo médio</p><p className="tnum text-2xl font-extrabold">{data.sum.rate != null ? `${nf(data.sum.rate, m.meterType === "hodometro" ? 2 : 1)} ${rateUnit(m)}` : "—"}</p>{data.sum.rate == null && <p className="text-xs text-muted">{data.sum.reason}</p>}{data.sum.rate != null && <p className="text-xs text-muted">{data.sum.intervals} ciclos de tanque cheio</p>}</Card>
        <Card className="p-4"><p className="text-sm text-muted font-semibold">Total abastecido</p><p className="tnum text-2xl font-extrabold">{L(total)}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted font-semibold">Tanque / combustível</p><p className="text-2xl font-extrabold">{L(m.tankCapacity)}</p><p className="text-xs text-muted">{state.products.find((p) => p.id === m.productId)?.name}</p></Card>
      </div>
      {m.notes && <p className="mt-3 text-muted">{m.notes}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_22rem] gap-4 mt-4 items-start">
        <Card className="overflow-hidden">
          <h2 className="text-lg font-bold p-4 pb-2">Histórico de abastecimentos</h2>
          {data.refs.length ? (
            <ul className="divide-y divide-line">
              {data.refs.slice(0, 40).map((r) => (
                <li key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <span><span className="font-semibold block">{dt(r.at)}</span><span className="text-sm text-muted">{state.operators.find((o) => o.id === r.operatorId)?.name} · {state.pumps.find((p) => p.id === r.pumpId)?.name}{r.meter != null && ` · ${nf(r.meter, 1)} ${meterUnit(m)}`}</span></span>
                  <span className="text-right"><span className={cx("tnum font-bold block", r.status === "estornado" && "line-through text-muted")}>{L(r.liters)}</span>{r.status === "estornado" ? <Badge tone="bad">estornado</Badge> : r.fullTank ? <Badge tone="ok">cheio</Badge> : <Badge>parcial</Badge>}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="Sem abastecimentos" text="Os abastecimentos desta máquina aparecem aqui." />}
        </Card>
        <Card className="overflow-hidden">
          <h2 className="text-lg font-bold p-4 pb-2">Leituras do medidor</h2>
          {m.meterType === "nenhum" ? <p className="px-4 pb-4 text-muted">Máquina sem medidor.</p> : (
            <ul className="divide-y divide-line">
              {data.readings.slice(0, 20).map((r, i) => (
                <li key={i} className="px-4 py-2.5">
                  <div className="flex justify-between gap-2"><span className="tnum font-bold">{nf(r.value, 1)} {meterUnit(m)}</span><span className="text-sm text-muted">{dOnly(r.at)}</span></div>
                  <p className="text-xs text-muted">{r.source}{r.by && ` · ${r.by}`}</p>
                  {r.just && <p className="text-xs text-warn">Justificativa: {r.just}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Sheet open={confirmOff} onClose={() => setConfirmOff(false)} title="Inativar máquina?" footer={<><Button onClick={() => setConfirmOff(false)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={() => setActive(false)}>Inativar</Button></>}>
        <p>Máquinas inativas não aparecem no registro de abastecimento. O histórico é mantido e ela pode ser reativada.</p>
      </Sheet>
    </>
  );
}
