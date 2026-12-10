"use client";
// Tela de Automação no modo conectado: dispositivos e eventos reais vindos da API (/integrations).
// O Connect só RECEBE dados dos equipamentos. Nenhum botão daqui envia comando a bomba.
import { useCallback, useEffect, useState } from "react";
import { useDemo } from "@/data/store";
import { toFormError } from "@/data/api";
import { useSubmit } from "@/data/useSubmit";
import { dt, L } from "@/domain/format";
import { Button, Card, Field, Input, Select, PageHeader, Badge, Sheet, EmptyState, Segmented, Textarea } from "@/components/ui";
import { IcAuto, IcMais, IcAlerta } from "@/components/icons";

type Kind = "medidor" | "controlador" | "sensor_nivel" | "gateway";
type EventStatus = "recebido" | "processado" | "aguardando_complemento" | "rejeitado";
export interface RemoteDevice {
  id: string; farmId: string; name: string; kind: Kind; adapter: string;
  manufacturer: string | null; model: string | null; serial: string | null; protocol: string | null;
  pumpId: string | null; tankId: string | null; active: boolean; keyPrefix: string;
  lastSeenAt: string | null; createdAt: string; communication: "ok" | "sem_comunicacao" | "nunca";
}
interface RemoteEvent {
  id: string; deviceId: string; device: { name: string }; externalId: string; adapter: string; type: string;
  raw: unknown; normalized: { liters?: number; machineCode?: string; meter?: number; occurredAt?: string } | null;
  occurredAt: string | null; receivedAt: string; status: EventStatus; reason: string | null; attempts: number; refuelingId: string | null;
}

const kindLabel: Record<Kind, string> = { medidor: "Medidor de vazão", controlador: "Controlador de bomba", sensor_nivel: "Sensor de nível", gateway: "Gateway" };
const statusInfo: Record<EventStatus, { label: string; tone: "ok" | "warn" | "bad" | "info" }> = {
  processado: { label: "abastecimento criado", tone: "ok" },
  aguardando_complemento: { label: "aguardando complemento", tone: "warn" },
  rejeitado: { label: "rejeitado", tone: "bad" },
  recebido: { label: "em processamento", tone: "info" },
};
const commInfo: Record<RemoteDevice["communication"], { label: string; tone: "ok" | "warn" | "neutral" }> = {
  ok: { label: "comunicando", tone: "ok" },
  sem_comunicacao: { label: "sem comunicação há mais de 24 h", tone: "warn" },
  nunca: { label: "nunca comunicou", tone: "neutral" },
};

export function AutomacaoConectada() {
  const { api, can, state, toast, farmId, online } = useDemo();
  const [devices, setDevices] = useState<RemoteDevice[] | null>(null);
  const [events, setEvents] = useState<RemoteEvent[] | null>(null);
  const [filter, setFilter] = useState<"pendentes" | EventStatus | "todos">("pendentes");
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<{ device: RemoteDevice; key: string } | null>(null);
  const [completing, setCompleting] = useState<RemoteEvent | null>(null);
  const manage = can("device.manage"), handle = can("event.handle"), read = can("device.read");
  const farmQ = farmId === "all" ? "" : `farmId=${farmId}`;

  const load = useCallback(async () => {
    if (!api || !read) return;
    try {
      const status = filter === "todos" || filter === "pendentes" ? "" : `status=${filter}`;
      const q = [farmQ, status].filter(Boolean).join("&");
      const [ds, es] = await Promise.all([
        api.get<RemoteDevice[]>(`/integrations/devices${farmQ ? `?${farmQ}` : ""}`),
        api.get<RemoteEvent[]>(`/integrations/events${q ? `?${q}` : ""}`),
      ]);
      setDevices(ds);
      setEvents(filter === "pendentes" ? es.filter((e) => e.status === "aguardando_complemento" || e.status === "rejeitado") : es);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar.");
    }
  }, [api, farmQ, filter, read]);
  useEffect(() => { const t = setTimeout(() => { void load(); }, 0); return () => clearTimeout(t); }, [load]);

  if (!read) return (<><PageHeader title="Automação" /><Card><EmptyState icon={<IcAuto />} title="Sem acesso à Automação" text="Seu papel não permite ver dispositivos e eventos. Fale com o administrador da empresa." /></Card></>);

  const farmName = (id: string) => state.farms.find((f) => f.id === id)?.name ?? "—";
  const deviceName = (id: string) => devices?.find((d) => d.id === id)?.name ?? "dispositivo";

  return (
    <>
      <PageHeader title="Automação" subtitle="AgroFuel Connect: recebe dados de medidores e controladores de terceiros, por adaptador de fabricante."
        actions={manage ? <Button variant="dark" onClick={() => setCreating(true)} disabled={!online}><IcMais width={18} />Cadastrar dispositivo</Button> : undefined} />

      <div className="rounded-2xl border-2 border-info/30 bg-info-bg text-info p-4 flex gap-3 mb-5">
        <IcAlerta className="shrink-0 mt-0.5" />
        <div className="text-[15px]">
          <p className="font-bold">Nenhum fabricante validado ainda.</p>
          <p>Os dispositivos usam o adaptador genérico de referência (generico-http-v1), testado só com o simulador. Um equipamento real precisa de adaptador próprio, documentação do fabricante e teste em ambiente controlado antes do uso na operação.</p>
          <p className="mt-1">O Connect só recebe dados. Ele não liga, não libera e não bloqueia bombas.</p>
        </div>
      </div>

      {loadError && <Card className="p-4 mb-5 border-bad/40"><p className="text-bad font-semibold">Não foi possível carregar a Automação: {loadError}</p><Button size="sm" className="mt-2" onClick={() => void load()}>Tentar de novo</Button></Card>}

      <h2 className="text-xl font-bold mb-3">Dispositivos</h2>
      {devices === null ? <Card className="p-4 mb-8 text-muted">Carregando…</Card> : devices.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8">
          {devices.map((d) => <DeviceCard key={d.id} d={d} farm={farmName(d.farmId)} manage={manage && online} onChanged={load} onKey={(key) => setRevealed({ device: d, key })} />)}
        </div>
      ) : <Card className="mb-8"><EmptyState icon={<IcAuto />} title="Nenhum dispositivo cadastrado" text={manage ? "Cadastre um dispositivo para gerar a chave que ele usa ao enviar eventos." : "Peça a um administrador ou técnico para cadastrar os dispositivos."} action={manage ? <Button variant="dark" onClick={() => setCreating(true)} disabled={!online}>Cadastrar dispositivo</Button> : undefined} /></Card>}

      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <h2 className="text-xl font-bold">Eventos recebidos</h2>
        <div className="flex items-center gap-2">
          <Segmented label="Filtrar eventos" value={filter} onChange={setFilter} options={[
            { value: "pendentes", label: "Pendentes" }, { value: "processado", label: "Processados" }, { value: "todos", label: "Todos" },
          ]} />
          <Button size="sm" onClick={() => void load()}>Atualizar</Button>
        </div>
      </div>
      {events === null ? <Card className="p-4 text-muted">Carregando…</Card> : events.length ? (
        <div className="space-y-3">
          {events.map((e) => <EventRow key={e.id} e={e} device={e.device?.name ?? deviceName(e.deviceId)} handle={handle && online} onComplete={() => setCompleting(e)} onChanged={load} />)}
        </div>
      ) : <Card><EmptyState title={filter === "pendentes" ? "Nenhum evento pendente" : "Nenhum evento"} text={filter === "pendentes" ? "Eventos incompletos ou recusados aparecem aqui para você completar ou tentar de novo." : "Quando um dispositivo enviar eventos, eles aparecem aqui, inclusive os recusados, para diagnóstico."} /></Card>}

      <NovoDispositivoConectado open={creating} onClose={() => setCreating(false)} onCreated={(device, key) => { setCreating(false); setRevealed({ device, key }); void load(); }} />
      <ChaveUmaVez data={revealed} onClose={() => setRevealed(null)} />
      <CompletarEvento e={completing} onClose={() => setCompleting(null)} onDone={() => { setCompleting(null); toast("Evento completado. O abastecimento foi registrado."); void load(); }} />
    </>
  );
}

function DeviceCard({ d, farm, manage, onChanged, onKey }: { d: RemoteDevice; farm: string; manage: boolean; onChanged: () => void; onKey: (key: string) => void }) {
  const { api, state, toast, reload } = useDemo();
  const [confirm, setConfirm] = useState<"" | "rotate" | "toggle">("");
  const { busy, submit } = useSubmit(() => {});
  const comm = commInfo[d.communication];
  const rotate = () => submit(() => api!.post<RemoteDevice & { key: string }>(`/integrations/devices/${d.id}/rotate-key`), (r) => { setConfirm(""); onKey(r.key); onChanged(); });
  const toggle = () => submit(() => api!.patch<RemoteDevice>(`/integrations/devices/${d.id}`, { active: !d.active }), () => { setConfirm(""); toast(d.active ? "Dispositivo desativado. Eventos dele serão recusados." : "Dispositivo reativado."); onChanged(); void reload(); });
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted">{kindLabel[d.kind]} · {farm}</p>
          <p className="text-lg font-bold">{d.name}</p>
        </div>
        {d.active ? <Badge tone={comm.tone}>{comm.label}</Badge> : <Badge tone="bad">inativo</Badge>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm mt-3">
        <dt className="text-muted">Vínculo</dt><dd>{[state.pumps.find((p) => p.id === d.pumpId)?.name, state.tanks.find((t) => t.id === d.tankId)?.name].filter(Boolean).join(" · ") || "—"}</dd>
        <dt className="text-muted">Fabricante / modelo</dt><dd>{d.manufacturer || "A definir"} · {d.model || "A definir"}</dd>
        <dt className="text-muted">Adaptador</dt><dd className="font-mono text-[13px]">{d.adapter}</dd>
        <dt className="text-muted">Última comunicação</dt><dd>{d.lastSeenAt ? dt(d.lastSeenAt) : "Nunca"}</dd>
        <dt className="text-muted">Identificador</dt><dd className="font-mono text-[13px] break-all">{d.id}</dd>
        <dt className="text-muted">Chave</dt><dd className="font-mono text-[13px]">{d.keyPrefix}…</dd>
      </dl>
      {manage && (
        <div className="flex flex-wrap gap-2 mt-3">
          {confirm === "rotate" ? <>
            <p className="text-sm w-full">A chave atual para de funcionar na hora. O equipamento precisa receber a nova.</p>
            <Button size="sm" variant="danger" onClick={rotate} disabled={busy}>Confirmar troca</Button><Button size="sm" variant="ghost" onClick={() => setConfirm("")}>Cancelar</Button>
          </> : confirm === "toggle" ? <>
            <p className="text-sm w-full">{d.active ? "Eventos deste dispositivo passam a ser recusados." : "O dispositivo volta a poder enviar eventos."}</p>
            <Button size="sm" variant={d.active ? "danger" : "primary"} onClick={toggle} disabled={busy}>{d.active ? "Confirmar desativação" : "Confirmar reativação"}</Button><Button size="sm" variant="ghost" onClick={() => setConfirm("")}>Cancelar</Button>
          </> : <>
            <Button size="sm" onClick={() => setConfirm("rotate")}>Trocar chave</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm("toggle")}>{d.active ? "Desativar" : "Reativar"}</Button>
          </>}
        </div>
      )}
    </Card>
  );
}

function EventRow({ e, device, handle, onComplete, onChanged }: { e: RemoteEvent; device: string; handle: boolean; onComplete: () => void; onChanged: () => void }) {
  const { api, toast, reload } = useDemo();
  const [raw, setRaw] = useState(false);
  const { busy, submit } = useSubmit(() => {});
  const s = statusInfo[e.status];
  const open = e.status === "aguardando_complemento" || e.status === "rejeitado";
  const retry = () => submit(() => api!.post<RemoteEvent>(`/integrations/events/${e.id}/reprocess`), (r) => {
    toast(r.status === "processado" ? "Processado: o abastecimento foi registrado." : `Ainda não foi possível: ${r.reason ?? r.status}`, r.status === "processado" ? "ok" : "erro");
    onChanged(); if (r.status === "processado") void reload();
  });
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-muted">{device} · recebido {dt(e.receivedAt)}{e.attempts > 1 ? ` · ${e.attempts} tentativas` : ""}</p>
          <p className="font-bold">{e.normalized?.liters != null ? `Abastecimento de ${L(e.normalized.liters)}` : "Evento sem dados utilizáveis"}{e.normalized?.machineCode ? ` · máquina ${e.normalized.machineCode}` : ""}</p>
          <p className="text-sm text-muted font-mono break-all">{e.externalId}</p>
        </div>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      {e.reason && <p className={`text-sm mt-2 ${e.status === "rejeitado" ? "text-bad" : "text-warn"}`}>{e.reason}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        {handle && open && e.normalized && <Button size="sm" variant="primary" onClick={onComplete}>Completar</Button>}
        {handle && open && e.normalized && <Button size="sm" onClick={retry} disabled={busy}>Tentar de novo</Button>}
        <Button size="sm" variant="ghost" onClick={() => setRaw((x) => !x)} aria-expanded={raw}>{raw ? "Ocultar dados recebidos" : "Ver dados recebidos"}</Button>
      </div>
      {raw && <pre className="mt-3 text-xs bg-paper border border-line rounded-xl p-3 overflow-x-auto">{JSON.stringify(e.raw, null, 2)}</pre>}
    </Card>
  );
}

function NovoDispositivoConectado({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (d: RemoteDevice, key: string) => void }) {
  const { state, api, farmId } = useDemo();
  const init = { name: "", kind: "", farmId: farmId === "all" ? "" : farmId, pumpId: "", tankId: "", manufacturer: "", model: "", serial: "", protocol: "" };
  const [f, setF] = useState(init);
  const [e, setE] = useState<Record<string, string>>({});
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setE((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const close = () => { setF(init); setE({}); onClose(); };
  const { busy, submit } = useSubmit(setE);
  const save = () => submit(async () => {
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ""));
    return api!.post<RemoteDevice & { key: string }>("/integrations/devices", body).catch((x) => toFormError(x));
  }, (r) => { const { key, ...device } = r; setF(init); setE({}); onCreated(device, key); });
  return (
    <Sheet open={open} onClose={close} title="Cadastrar dispositivo" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>Cadastrar e gerar chave</Button></>}>
      <p className="text-muted mb-4">O cadastro gera um identificador e uma chave. O equipamento usa os dois para enviar eventos. Nenhuma conexão é aberta daqui para o equipamento.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Nome" required htmlFor="cdn" error={e.name}><Input id="cdn" value={f.name} onChange={(x) => set({ name: x.target.value })} error={e.name} placeholder="Ex.: Medidor da Bomba Comboio" /></Field>
        <Field label="Tipo" required htmlFor="cdk" error={e.kind}><Select id="cdk" value={f.kind} onChange={(x) => set({ kind: x.target.value })} error={e.kind}><option value="">Selecione</option>{Object.entries(kindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Propriedade" required htmlFor="cdf" error={e.farmId}><Select id="cdf" value={f.farmId} onChange={(x) => set({ farmId: x.target.value, pumpId: "", tankId: "" })} error={e.farmId}><option value="">Selecione</option>{state.farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Bomba vinculada" htmlFor="cdp" error={e.pumpId} hint="Eventos sem bomba usam esta."><Select id="cdp" value={f.pumpId} onChange={(x) => set({ pumpId: x.target.value, tankId: state.pumps.find((p) => p.id === x.target.value)?.tankId ?? f.tankId })} error={e.pumpId}><option value="">Nenhuma</option>{state.pumps.filter((p) => !f.farmId || p.farmId === f.farmId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Fabricante" htmlFor="cdm"><Input id="cdm" value={f.manufacturer} onChange={(x) => set({ manufacturer: x.target.value })} placeholder="A definir" /></Field>
        <Field label="Modelo" htmlFor="cdmo"><Input id="cdmo" value={f.model} onChange={(x) => set({ model: x.target.value })} placeholder="A definir" /></Field>
        <Field label="Nº de série" htmlFor="cds"><Input id="cds" value={f.serial} onChange={(x) => set({ serial: x.target.value })} /></Field>
        <Field label="Protocolo" htmlFor="cdpr" hint="Ex.: API HTTP, MQTT, Modbus"><Input id="cdpr" value={f.protocol} onChange={(x) => set({ protocol: x.target.value })} placeholder="A definir" /></Field>
      </div>
    </Sheet>
  );
}

/** Mostra a chave uma única vez. Depois de fechar, só o servidor tem o hash. */
function ChaveUmaVez({ data, onClose }: { data: { device: RemoteDevice; key: string } | null; onClose: () => void }) {
  const { toast } = useDemo();
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${what} copiado.`); } catch { toast("Não foi possível copiar. Selecione e copie manualmente.", "erro"); }
  };
  return (
    <Sheet open={!!data} onClose={onClose} title="Chave do dispositivo" footer={<Button variant="primary" onClick={onClose}>Já guardei a chave</Button>}>
      {data && <>
        <div className="rounded-xl bg-warn-bg text-warn p-3 mb-4 font-semibold">Esta chave aparece só agora. Guarde-a no equipamento ou num cofre de senhas. Se perder, troque a chave.</div>
        <Field label="Identificador (cabeçalho x-device-id)" htmlFor="kid"><div className="flex gap-2"><Input id="kid" readOnly value={data.device.id} className="font-mono" /><Button size="sm" onClick={() => void copy(data.device.id, "Identificador")}>Copiar</Button></div></Field>
        <div className="h-3" />
        <Field label="Chave (cabeçalho x-device-key)" htmlFor="kkey"><div className="flex gap-2"><Input id="kkey" readOnly value={data.key} className="font-mono" /><Button size="sm" onClick={() => void copy(data.key, "Chave")}>Copiar</Button></div></Field>
        <p className="text-sm text-muted mt-4">O equipamento envia eventos para <span className="font-mono">POST /api/v1/integrations/events</span> no formato do adaptador genérico. Veja docs/api.md.</p>
      </>}
    </Sheet>
  );
}

function CompletarEvento({ e, onClose, onDone }: { e: RemoteEvent | null; onClose: () => void; onDone: () => void }) {
  const { state, api, reload } = useDemo();
  const init = { machineId: "", operatorId: "", meter: "", fullTank: "nao", meterJustification: "", balanceJustification: "" };
  const [f, setF] = useState(init);
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const close = () => { setF(init); setErr({}); onClose(); };
  const { busy, submit } = useSubmit(setErr);
  const m = state.machines.find((x) => x.id === f.machineId);
  const save = () => submit(() => api!.post(`/integrations/events/${e!.id}/complete`, {
    machineId: f.machineId || undefined, operatorId: f.operatorId || undefined,
    meter: f.meter === "" ? undefined : Number(f.meter.replace(",", ".")), fullTank: f.fullTank === "sim",
    meterJustification: f.meterJustification || undefined, balanceJustification: f.balanceJustification || undefined,
  }).catch((x) => toFormError(x)), () => { setF(init); setErr({}); void reload(); onDone(); });
  return (
    <Sheet open={!!e} onClose={close} title="Completar evento" footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>Registrar abastecimento</Button></>}>
      {e && <>
        <p className="text-muted mb-4">{e.normalized?.liters != null ? `${L(e.normalized.liters)} recebidos do dispositivo ${e.device?.name ?? ""}` : ""}{e.normalized?.occurredAt ? ` em ${dt(e.normalized.occurredAt)}` : ""}. Informe o que o equipamento não mandou. O registro fica como semiautomático, com seu nome.</p>
        {err._ && <p className="text-bad text-sm mb-3">{err._}</p>}
        <div className="grid grid-cols-1 gap-4">
          <Field label="Máquina" required htmlFor="ceM" error={err.machineId}><Select id="ceM" value={f.machineId} onChange={(x) => set({ machineId: x.target.value, meter: "" })} error={err.machineId}><option value="">Selecione</option>{state.machines.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select></Field>
          <Field label="Operador" required htmlFor="ceO" error={err.operatorId}><Select id="ceO" value={f.operatorId} onChange={(x) => set({ operatorId: x.target.value })} error={err.operatorId}><option value="">Selecione</option>{state.operators.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          {m && m.meterType !== "nenhum" && <Field label={m.meterType === "hodometro" ? "Hodômetro (km)" : "Horímetro (h)"} required htmlFor="ceR" error={err.meter}><Input id="ceR" inputMode="decimal" value={f.meter} onChange={(x) => set({ meter: x.target.value })} error={err.meter} /></Field>}
          <Field label="Tanque cheio?" htmlFor="ceF"><Select id="ceF" value={f.fullTank} onChange={(x) => set({ fullTank: x.target.value })}><option value="nao">Não</option><option value="sim">Sim</option></Select></Field>
          {(err.meterJustification || f.meterJustification) && <Field label="Justificativa da leitura" required htmlFor="ceJ" error={err.meterJustification}><Textarea id="ceJ" value={f.meterJustification} onChange={(x) => set({ meterJustification: x.target.value })} error={err.meterJustification} /></Field>}
          {(err.balanceJustification || f.balanceJustification) && <Field label="Justificativa de saldo" required htmlFor="ceB" error={err.balanceJustification}><Textarea id="ceB" value={f.balanceJustification} onChange={(x) => set({ balanceJustification: x.target.value })} error={err.balanceJustification} /></Field>}
        </div>
      </>}
    </Sheet>
  );
}

/** Alertas de equipamento para o Painel (modo conectado): silêncio acima de 24 h e eventos pendentes. */
export function useDeviceAlerts() {
  const { api, can, mode, farmId } = useDemo();
  const [alerts, setAlerts] = useState<{ tone: "warn" | "info"; title: string; text: string }[]>([]);
  const enabled = mode === "api" && !!api && can("device.read");
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const q = farmId === "all" ? "" : `farmId=${farmId}`;
    void Promise.all([
      api!.get<RemoteDevice[]>(`/integrations/devices${q ? `?${q}` : ""}`),
      api!.get<RemoteEvent[]>(`/integrations/events?limit=500${q ? `&${q}` : ""}`),
    ]).then(([ds, es]) => {
      if (!alive) return;
      const a: { tone: "warn" | "info"; title: string; text: string }[] = [];
      for (const d of ds.filter((x) => x.active && x.communication !== "ok"))
        a.push({ tone: "warn", title: `Dispositivo sem comunicação: ${d.name}`, text: d.lastSeenAt ? `Último contato em ${dt(d.lastSeenAt)} (mais de 24 h).` : "Cadastrado, mas nunca enviou dados." });
      const pending = es.filter((e) => e.status === "aguardando_complemento" || e.status === "rejeitado").length;
      if (pending) a.push({ tone: "info", title: `${pending} evento(s) de equipamento pendente(s)`, text: "Aguardando complemento ou recusados. Complete ou tente de novo na Automação." });
      setAlerts(a);
    }).catch(() => { /* sem rede: o Painel segue sem estes alertas */ });
    return () => { alive = false; };
  }, [enabled, api, farmId]);
  return enabled ? alerts : [];
}
