"use client";
import { useState } from "react";
import { useDemo, useScoped } from "@/data/store";
import { useSubmit } from "@/data/useSubmit";
import { dOnly } from "@/domain/format";
import type { Device } from "@/domain/types";
import { Button, Card, Field, Input, Select, PageHeader, Badge, Sheet, EmptyState } from "@/components/ui";
import { IcAuto, IcMais, IcAlerta } from "@/components/icons";
import { AutomacaoConectada } from "./AutomacaoConectada";

const kindLabel: Record<Device["kind"], string> = { medidor: "Medidor de vazão", controlador: "Controlador de bomba", sensor_nivel: "Sensor de nível", gateway: "Gateway" };

export function Automacao() {
  const { mode } = useDemo();
  return mode === "api" ? <AutomacaoConectada /> : <AutomacaoDemo />;
}

function AutomacaoDemo() {
  const { state, mode } = useDemo();
  const sc = useScoped();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title="Automação" subtitle="AgroFuel Connect: integração com equipamentos de terceiros, por adaptador de fabricante."
        actions={mode === "demo" ? <Button variant="dark" onClick={() => setOpen(true)}><IcMais width={18} />Cadastrar dispositivo</Button> : undefined} />

      <div className="rounded-2xl border-2 border-info/30 bg-info-bg text-info p-4 flex gap-3 mb-5">
        <IcAlerta className="shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Nenhum equipamento está conectado.</p>
          <p className="text-[15px]">{mode === "demo"
            ? "Esta é a demonstração com dados fictícios: os dispositivos abaixo são apenas cadastros. No modo conectado, o AgroFuel Connect já recebe eventos pelo adaptador genérico de referência (testado com simulador). Nenhum fabricante foi validado ainda."
            : ""}</p>
        </div>
      </div>

      <h2 className="text-xl font-bold mb-3">Dispositivos cadastrados</h2>
      {sc.devices.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8">
          {sc.devices.map((d) => (
            <Card key={d.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-muted">{kindLabel[d.kind]} · {state.farms.find((f) => f.id === d.farmId)?.name}</p>
                  <p className="text-lg font-bold">{d.name}</p>
                </div>
                <Badge>não implementada</Badge>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm mt-3">
                <dt className="text-muted">Vínculo</dt><dd>{[state.pumps.find((p) => p.id === d.pumpId)?.name, state.tanks.find((t) => t.id === d.tankId)?.name].filter(Boolean).join(" · ") || "—"}</dd>
                <dt className="text-muted">Fabricante / modelo</dt><dd>{d.manufacturer} · {d.model}</dd>
                <dt className="text-muted">Protocolo</dt><dd>{d.protocol}</dd>
                <dt className="text-muted">Nº de série</dt><dd>{d.serial}</dd>
                <dt className="text-muted">Última comunicação</dt><dd>Nunca (sem integração)</dd>
                <dt className="text-muted">Cadastrado em</dt><dd>{dOnly(d.createdAt)}</dd>
              </dl>
            </Card>
          ))}
        </div>
      ) : <Card className="mb-8"><EmptyState icon={<IcAuto />} title="Nenhum dispositivo cadastrado" text={mode === "demo" ? "Cadastre medidores, sensores ou controladores para preparar a integração. Nenhum será conectado nesta fase." : ""} action={mode === "demo" ? <Button variant="dark" onClick={() => setOpen(true)}>Cadastrar dispositivo</Button> : undefined} /></Card>}

      <h2 className="text-xl font-bold mb-3">Eventos recebidos</h2>
      <Card className="mb-8"><EmptyState title="Nenhum evento recebido" text="Quando houver integração, os eventos dos equipamentos chegam aqui, inclusive os rejeitados por duplicidade ou dados incompletos, para diagnóstico." /></Card>

      <section aria-labelledby="ex" className="rounded-2xl border-2 border-dashed border-muted/40 p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <Badge tone="warn">Exemplo ilustrativo</Badge>
          <h2 id="ex" className="text-lg font-bold">Como esta tela vai funcionar com integração</h2>
        </div>
        <p className="text-muted mb-4">Os estados e eventos abaixo são exemplos estáticos para validar o desenho. Não vêm de nenhum equipamento.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          {[
            { b: <Badge tone="ok">online</Badge>, t: "Comunicou nos últimos 5 min" },
            { b: <Badge tone="warn">sem comunicação</Badge>, t: "Sem sinal acima do limite configurado" },
            { b: <Badge tone="bad">erro</Badge>, t: "Falha de autenticação ou dado inválido" },
            { b: <Badge>não implementada</Badge>, t: "Cadastrado, sem adaptador (estado atual)" },
          ].map((s, i) => <div key={i} className="rounded-xl bg-card border border-line p-3 opacity-90">{s.b}<p className="text-sm text-muted mt-2">{s.t}</p></div>)}
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-card opacity-90">
          <table className="w-full text-sm min-w-[600px]">
            <thead className="bg-paper text-left text-muted"><tr><th className="p-2.5">Exemplo de evento</th><th className="p-2.5">Chave de idempotência</th><th className="p-2.5">Resultado</th></tr></thead>
            <tbody className="divide-y divide-line">
              <tr><td className="p-2.5">Abastecimento de 182,4 L na bomba</td><td className="p-2.5 font-mono">evt-exemplo-001</td><td className="p-2.5"><Badge tone="ok">abastecimento criado</Badge></td></tr>
              <tr><td className="p-2.5">Mesmo evento reenviado</td><td className="p-2.5 font-mono">evt-exemplo-001</td><td className="p-2.5"><Badge tone="info">duplicado ignorado</Badge></td></tr>
              <tr><td className="p-2.5">Evento sem identificação da máquina</td><td className="p-2.5 font-mono">evt-exemplo-002</td><td className="p-2.5"><Badge tone="warn">aguardando complemento</Badge></td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted mt-4">Para ligar um equipamento real: fabricante e modelo do piloto, documentação do protocolo, adaptador próprio e teste em ambiente controlado. Comandos de bomba não fazem parte do Connect e exigem análise de segurança à parte.</p>
      </section>

      <NovoDispositivo open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NovoDispositivo({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, actions, toast, farmId } = useDemo();
  const init = { name: "", kind: "", farmId: farmId === "all" ? "" : farmId, pumpId: "", tankId: "", manufacturer: "", model: "", serial: "", protocol: "" };
  const [f, setF] = useState(init);
  const [e, setE] = useState<Record<string, string>>({});
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setE((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const close = () => { setF(init); setE({}); onClose(); };
  const { busy, submit } = useSubmit(setE);
  const save = () => submit(() => actions.addDevice({ ...f, kind: (f.kind || undefined) as Device["kind"] }), () => { toast("Dispositivo cadastrado. Ele não será conectado nesta fase."); close(); });
  return (
    <Sheet open={open} onClose={close} title="Cadastrar dispositivo" wide footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>Salvar cadastro</Button></>}>
      <p className="text-muted mb-4">Somente cadastro. Nenhuma conexão é feita com o equipamento.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Nome" required htmlFor="dn" error={e.name}><Input id="dn" value={f.name} onChange={(x) => set({ name: x.target.value })} error={e.name} placeholder="Ex.: Medidor da Bomba Comboio" /></Field>
        <Field label="Tipo" required htmlFor="dk" error={e.kind}><Select id="dk" value={f.kind} onChange={(x) => set({ kind: x.target.value })} error={e.kind}><option value="">Selecione</option>{Object.entries(kindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Propriedade" required htmlFor="df" error={e.farmId}><Select id="df" value={f.farmId} onChange={(x) => set({ farmId: x.target.value, pumpId: "", tankId: "" })} error={e.farmId}><option value="">Selecione</option>{state.farms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Bomba vinculada" htmlFor="dp"><Select id="dp" value={f.pumpId} onChange={(x) => set({ pumpId: x.target.value, tankId: state.pumps.find((p) => p.id === x.target.value)?.tankId ?? f.tankId })}><option value="">Nenhuma</option>{state.pumps.filter((p) => !f.farmId || p.farmId === f.farmId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Fabricante" htmlFor="dm"><Input id="dm" value={f.manufacturer} onChange={(x) => set({ manufacturer: x.target.value })} placeholder="A definir" /></Field>
        <Field label="Modelo" htmlFor="dmo"><Input id="dmo" value={f.model} onChange={(x) => set({ model: x.target.value })} placeholder="A definir" /></Field>
        <Field label="Nº de série" htmlFor="ds"><Input id="ds" value={f.serial} onChange={(x) => set({ serial: x.target.value })} /></Field>
        <Field label="Protocolo" htmlFor="dpr" hint="Ex.: API HTTP, MQTT, Modbus"><Input id="dpr" value={f.protocol} onChange={(x) => set({ protocol: x.target.value })} placeholder="A definir" /></Field>
      </div>
    </Sheet>
  );
}
