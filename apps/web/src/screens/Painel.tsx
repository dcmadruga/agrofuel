"use client";
import { useMemo, useState } from "react";
import { useDemo, useScoped } from "@/data/store";
import { balancesByTank } from "@/domain/stock";
import { L, nf, dt, daysAgo, startOfToday, brl } from "@/domain/format";
import { Card, Kpi, Level, PageHeader, Segmented, Badge, Button, EmptyState } from "@/components/ui";
import { IcAlerta, IcBomba, IcOk, IcTanque, IcSeta } from "@/components/icons";
import type { Route } from "@/components/router";
import { useDeviceAlerts } from "./AutomacaoConectada";

const TOL = 0.005; // tolerância de divergência do protótipo (0,5%)

export function Painel({ go }: { go: (r: Route) => void }) {
  const { state } = useDemo();
  const sc = useScoped();
  const [period, setPeriod] = useState<"7" | "30" | "90">("30");
  const from = daysAgo(+period);
  const bal = useMemo(() => balancesByTank(state), [state]);

  const data = useMemo(() => {
    const today = startOfToday();
    const conf = sc.refuelings.filter((r) => r.status === "confirmado");
    const inPeriod = conf.filter((r) => r.at >= from);
    const todayList = conf.filter((r) => r.at >= today);
    const received = sc.receipts.filter((r) => r.at >= from);
    const moved = sc.movements.filter((m) => m.at >= from && m.type !== "estorno").reduce((s, m) => s + Math.abs(m.liters), 0);
    const byMachine = new Map<string, number>();
    for (const r of inPeriod) byMachine.set(r.machineId, (byMachine.get(r.machineId) ?? 0) + r.liters);
    const top = [...byMachine.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const spend = received.reduce((s, r) => s + r.receivedLiters * r.unitPrice, 0);
    return { inPeriod, todayList, received, moved, top, spend, recent: [...conf].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6) };
  }, [sc, from]);

  const total = sc.tanks.reduce((s, t) => s + (bal[t.id] ?? 0), 0);
  const cap = sc.tanks.reduce((s, t) => s + t.capacity, 0);

  const deviceAlerts = useDeviceAlerts();
  const alerts = useMemo(() => {
    const a: { tone: "bad" | "warn" | "info"; title: string; text: string; route: Route }[] = [];
    for (const t of sc.tanks) if ((bal[t.id] ?? 0) < 0) a.push({ tone: "bad", title: `Saldo negativo: ${t.name}`, text: `${L(bal[t.id])} no saldo calculado, por abastecimento liberado acima do saldo. Registre o recebimento pendente ou faça um inventário.`, route: "estoque" });
    for (const t of sc.tanks) if ((bal[t.id] ?? 0) >= 0 && (bal[t.id] ?? 0) < t.minLevel) a.push({ tone: "bad", title: `Estoque baixo: ${t.name}`, text: `${L(bal[t.id])} de ${L(t.capacity)} · mínimo ${L(t.minLevel)}`, route: "estoque" });
    for (const t of sc.tanks) {
      const last = sc.inventories.filter((i) => i.tankId === t.id).sort((x, y) => y.at.localeCompare(x.at))[0];
      if (last && !last.adjustmentMovementId && last.calculated > 0 && Math.abs(last.measured - last.calculated) / last.calculated > TOL)
        a.push({ tone: "warn", title: `Divergência no inventário: ${t.name}`, text: `Medido ${L(last.measured)} × calculado ${L(last.calculated)} (${nf(((last.measured - last.calculated) / last.calculated) * 100, 1)}%). Sem ajuste registrado.`, route: "estoque" });
    }
    if (sc.devices.length) a.push({ tone: "info", title: "Dispositivos de demonstração", text: `${sc.devices.length} dispositivo(s) fictício(s) cadastrado(s), nenhum conectado. A integração funciona no modo conectado.`, route: "automacao" });
    for (const d of deviceAlerts) a.push({ ...d, route: "automacao" });
    return a;
  }, [sc, bal, deviceAlerts]);

  if (!sc.tanks.length && !sc.machines.length) {
    return (
      <>
        <PageHeader title="Painel" />
        <Card><EmptyState icon={<IcTanque />} title="Nenhum tanque ou máquina cadastrado" text="Comece cadastrando os tanques e as máquinas da propriedade. O painel mostra saldos, abastecimentos e alertas assim que houver registros." action={<Button variant="dark" onClick={() => go("maquinas")}>Cadastrar máquina</Button>} /></Card>
      </>
    );
  }

  const maxTop = Math.max(1, ...data.top.map(([, v]) => v));
  return (
    <>
      <PageHeader
        title="Painel"
        subtitle={`${sc.farms.map((f) => f.name).join(" e ")} · atualizado agora`}
        actions={<Segmented label="Período" value={period} onChange={setPeriod} options={[{ value: "7", label: "7 dias" }, { value: "30", label: "30 dias" }, { value: "90", label: "90 dias" }]} />}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <Kpi label="Saldo em estoque" value={nf(total)} unit="L" sub={`${nf((total / Math.max(cap, 1)) * 100)}% da capacidade (${nf(cap)} L)`} />
        <Kpi label="Abastecimentos hoje" value={nf(data.todayList.length)} sub={`${L(data.todayList.reduce((s, r) => s + r.liters, 0))} abastecidos`} />
        <Kpi label={`Recebido em ${period} dias`} value={nf(data.received.reduce((s, r) => s + r.receivedLiters, 0))} unit="L" sub={`${data.received.length} recebimento(s) · ${brl(data.spend)}`} />
        <Kpi label={`Abastecido em ${period} dias`} value={nf(data.inPeriod.reduce((s, r) => s + r.liters, 0))} unit="L" sub={`${data.inPeriod.length} registros · ${L(data.moved)} movimentados`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        <Card className="lg:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">Tanques</h2>
            <a href="#estoque" className="text-sm font-semibold text-info inline-flex items-center">Ver estoque<IcSeta width={16} /></a>
          </div>
          {sc.tanks.length ? (
            <ul className="flex flex-col gap-5">
              {sc.tanks.map((t) => (
                <li key={t.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1.5">
                    <p className="font-semibold">{t.name} <span className="text-muted font-normal">· {state.products.find((p) => p.id === t.productId)?.name} · {state.farms.find((f) => f.id === t.farmId)?.name}</span></p>
                    <p className="tnum font-bold">{L(bal[t.id] ?? 0)} <span className="text-muted font-normal">/ {nf(t.capacity)} L</span></p>
                  </div>
                  <Level value={bal[t.id] ?? 0} capacity={t.capacity} min={t.minLevel} />
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">Nenhum tanque nesta propriedade.</p>}
          <p className="text-xs text-muted mt-4">Saldo calculado pelo livro de movimentações. A marca vertical indica o nível mínimo.</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-bold mb-3">Alertas</h2>
          {alerts.length ? (
            <ul className="flex flex-col gap-2">
              {alerts.map((a, i) => (
                <li key={i}>
                  <button onClick={() => go(a.route)} className="w-full text-left rounded-xl border border-line p-3 hover:border-muted flex gap-3">
                    <span className={a.tone === "bad" ? "text-bad" : a.tone === "warn" ? "text-warn" : "text-info"}><IcAlerta /></span>
                    <span><span className="font-semibold block">{a.title}</span><span className="text-sm text-muted">{a.text}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="flex items-center gap-2 text-ok font-semibold"><IcOk />Nenhum alerta no momento.</p>}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        <Card className="p-5">
          <h2 className="text-lg font-bold">Máquinas com maior volume abastecido</h2>
          <p className="text-sm text-muted mb-4">Últimos {period} dias · volume abastecido, não consumo</p>
          {data.top.length ? (
            <ul className="flex flex-col gap-3">
              {data.top.map(([mid, v]) => {
                const m = state.machines.find((x) => x.id === mid)!;
                return (
                  <li key={mid}>
                    <a href={`#maquina-${mid}`} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-x-3 gap-y-1 group" title={`${m.code} ${m.name}: ${L(v)}`}>
                      <span className="truncate font-semibold group-hover:underline">{m.code} · {m.name}</span>
                      <span className="tnum font-semibold text-right sm:order-last">{L(v)}</span>
                      <span className="col-span-2 sm:col-span-1 h-3 rounded-r bg-paper"><span className="block h-3 rounded-r bg-cab-2" style={{ width: `${(v / maxTop) * 100}%` }} /></span>
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-muted">Nenhum abastecimento no período.</p>}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">Abastecimentos recentes</h2>
            <Button size="sm" variant="primary" onClick={() => go("abastecimento")}><IcBomba width={18} />Novo</Button>
          </div>
          {data.recent.length ? (
            <ul className="divide-y divide-line">
              {data.recent.map((r) => {
                const m = state.machines.find((x) => x.id === r.machineId);
                const op = state.operators.find((x) => x.id === r.operatorId);
                return (
                  <li key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <span className="min-w-0"><span className="font-semibold block truncate">{m?.code} · {m?.name}</span><span className="text-sm text-muted">{dt(r.at)} · {op?.name}</span></span>
                    <span className="text-right shrink-0"><span className="tnum font-bold block">{L(r.liters)}</span>{r.fullTank ? <Badge tone="ok">tanque cheio</Badge> : <Badge>parcial</Badge>}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-muted">Nenhum abastecimento registrado.</p>}
        </Card>
      </div>
    </>
  );
}
