"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDemo, useScoped } from "@/data/store";
import { machineIntervals, summarize, rateUnit, meterUnit, type ConsumptionInterval } from "@/domain/consumption";
import { weightedAvgPrice } from "@/domain/stock";
import { nf, daysAgo, dOnly, brl, L } from "@/domain/format";
import type { Machine } from "@/domain/types";
import { Card, Field, Select, PageHeader, Badge, EmptyState, Button } from "@/components/ui";
import { IcConsumo } from "@/components/icons";

export function Consumo() {
  const { state } = useDemo();
  const sc = useScoped();
  const [machineId, setMachineId] = useState("");
  const [period, setPeriod] = useState("90");
  const [activity, setActivity] = useState("");
  const from = period === "all" ? "" : daysAgo(+period);

  const rows = useMemo(() => sc.machines.map((m) => {
    const iv = machineIntervals(m, state.refuelings).filter((i) => i.end >= from && (!activity || i.activityId === activity));
    return { m, iv, sum: summarize(m, iv) };
  }), [sc.machines, state.refuelings, from, activity]);

  const price = weightedAvgPrice(sc.receipts.filter((r) => r.at >= from)) ?? weightedAvgPrice(sc.receipts);
  const hourRows = rows.filter((r) => r.m.meterType === "horimetro" && (!machineId || r.m.id === machineId));
  const kmRows = rows.filter((r) => r.m.meterType === "hodometro" && (!machineId || r.m.id === machineId));
  const noMeter = rows.filter((r) => r.m.meterType === "nenhum" && (!machineId || r.m.id === machineId));
  const sel = rows.find((r) => r.m.id === machineId);

  if (!sc.machines.length) return <><PageHeader title="Consumo" /><Card><EmptyState icon={<IcConsumo />} title="Sem máquinas para analisar" text="Os indicadores de consumo aparecem quando houver máquinas com abastecimentos e leituras de medidor." /></Card></>;

  const maxRate = Math.max(1, ...hourRows.map((r) => r.sum.rate ?? 0));
  return (
    <>
      <PageHeader title="Consumo" subtitle="Indicadores calculados por ciclo de tanque cheio. Abastecer não é o mesmo que consumir." />
      <Card className="p-4 mb-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
          <Field label="Máquina" htmlFor="cm"><Select id="cm" value={machineId} onChange={(e) => setMachineId(e.target.value)}><option value="">Todas</option>{sc.machines.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</Select></Field>
          <Field label="Período" htmlFor="cp"><Select id="cp" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option><option value="all">Tudo</option></Select></Field>
          <Field label="Atividade" htmlFor="ca"><Select id="ca" value={activity} onChange={(e) => setActivity(e.target.value)}><option value="">Todas</option>{state.activities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Button variant="ghost" onClick={() => { setMachineId(""); setPeriod("90"); setActivity(""); }}>Limpar filtros</Button>
        </div>
        <p className="text-sm text-muted mt-3">A propriedade é escolhida no topo da tela. Custo estimado com preço médio ponderado das compras do período: {price ? `${brl(price)}/L` : "sem compras"}.</p>
      </Card>

      {hourRows.length > 0 && (
        <Card className="p-5 mb-4">
          <h2 className="text-lg font-bold">Consumo por hora trabalhada (L/h)</h2>
          <p className="text-sm text-muted mb-4">Máquinas com horímetro · só ciclos fechados no período</p>
          <ul className="flex flex-col gap-3">
            {hourRows.map(({ m, sum }) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,11rem)_1fr_6rem] items-center gap-x-3 gap-y-1" title={sum.rate != null ? `${m.code}: ${nf(sum.rate, 1)} L/h em ${sum.intervals} ciclos` : sum.reason}>
                <button onClick={() => setMachineId(m.id)} className="text-left truncate font-semibold hover:underline">{m.code} · {m.name}</button>
                <span className="tnum font-bold text-right sm:order-last">{sum.rate != null ? `${nf(sum.rate, 1)} L/h` : "—"}</span>
                {sum.rate != null
                  ? <span className="col-span-2 sm:col-span-1 h-4 bg-paper rounded-r"><span className="block h-4 bg-cab-2 rounded-r" style={{ width: `${(sum.rate / maxRate) * 100}%` }} /></span>
                  : <span className="col-span-2 sm:col-span-1 text-sm text-muted">Dados insuficientes</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {sel && sel.m.meterType !== "nenhum" && <Evolucao m={sel.m} iv={sel.iv} />}

      <Card className="overflow-x-auto mb-4">
        <table className="w-full text-[15px] min-w-[680px]">
          <thead className="bg-paper text-left text-sm text-muted">
            <tr><th className="p-3">Máquina</th><th className="p-3 text-right">Ciclos</th><th className="p-3 text-right">Trabalho</th><th className="p-3 text-right">Litros consumidos</th><th className="p-3 text-right">Consumo</th><th className="p-3 text-right">Custo estimado</th><th className="p-3">Confiabilidade</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...hourRows, ...kmRows, ...noMeter].map(({ m, sum }) => (
              <tr key={m.id}>
                <td className="p-3 font-semibold"><a href={`#maquina-${m.id}`} className="hover:underline">{m.code} · {m.name}</a></td>
                <td className="p-3 text-right tnum">{sum.intervals || "—"}</td>
                <td className="p-3 text-right tnum">{sum.meterDelta ? `${nf(sum.meterDelta, 1)} ${meterUnit(m)}` : "—"}</td>
                <td className="p-3 text-right tnum">{sum.liters ? L(sum.liters) : "—"}</td>
                <td className="p-3 text-right tnum font-bold">{sum.rate != null ? `${nf(sum.rate, m.meterType === "hodometro" ? 2 : 1)} ${rateUnit(m)}` : "—"}</td>
                <td className="p-3 text-right tnum">{sum.rate != null && price ? `${brl(sum.rate * price)}/${meterUnit(m)}` : "—"}</td>
                <td className="p-3">{sum.rate == null ? <Badge tone="warn">{sum.reason}</Badge> : sum.intervals < 3 ? <Badge tone="warn">poucos ciclos</Badge> : <Badge tone="ok">calculado</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold mb-2">Como o consumo é calculado</h2>
        <ul className="text-sm text-muted list-disc pl-5 flex flex-col gap-1.5 max-w-3xl">
          <li>Um ciclo vai de um abastecimento com <strong>tanque cheio</strong> até o próximo tanque cheio da mesma máquina.</li>
          <li>Litros consumidos no ciclo = soma do que foi abastecido depois do primeiro tanque cheio até o segundo, inclusive parciais.</li>
          <li>Consumo = litros ÷ horas (ou km) entre as duas leituras. Abastecimentos estornados não entram.</li>
          <li>Sem ciclo fechado no período, o indicador mostra &quot;dados insuficientes&quot; em vez de uma estimativa.</li>
          <li>O filtro de atividade usa a atividade informada no abastecimento que fecha o ciclo. O consumo por hectare (L/ha) depende de área trabalhada e fica para depois.</li>
        </ul>
      </Card>
    </>
  );
}

/** Evolução do consumo por ciclo (um ponto por ciclo), SVG desenhado no tamanho real. */
function Evolucao({ m, iv }: { m: Machine; iv: ConsumptionInterval[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const pts = [...iv].sort((a, b) => a.end.localeCompare(b.end));
  if (pts.length < 2) return <Card className="p-5 mb-4"><h2 className="text-lg font-bold">Evolução por ciclo · {m.code}</h2><p className="text-muted mt-2">São necessários ao menos dois ciclos fechados no período para mostrar a evolução.</p></Card>;
  const H = 220, P = { l: 44, r: 16, t: 16, b: 28 };
  const rates = pts.map((p) => p.rate);
  const lo = Math.min(...rates) * 0.9, hi = Math.max(...rates) * 1.1;
  const t0 = new Date(pts[0].end).getTime(), t1 = new Date(pts.at(-1)!.end).getTime();
  const x = (s: string) => P.l + ((new Date(s).getTime() - t0) / Math.max(1, t1 - t0)) * (w - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  const avg = iv.reduce((s, i) => s + i.liters, 0) / iv.reduce((s, i) => s + i.meterDelta, 0);
  const dig = m.meterType === "hodometro" ? 2 : 1;
  const h = hover != null ? pts[hover] : null;
  return (
    <Card className="p-5 mb-4">
      <h2 className="text-lg font-bold">Evolução por ciclo · {m.code} {m.name}</h2>
      <p className="text-sm text-muted mb-2">{rateUnit(m)} em cada ciclo de tanque cheio · linha tracejada = média do período ({nf(avg, dig)} {rateUnit(m)})</p>
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg width={w} height={H} role="img" aria-label={`Consumo por ciclo da máquina ${m.code}`}>
          {ticks.map((t, i) => <g key={i}><line x1={P.l} x2={w - P.r} y1={y(t)} y2={y(t)} stroke="#e3e7df" /><text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#59645c">{nf(t, dig)}</text></g>)}
          <line x1={P.l} x2={w - P.r} y1={y(avg)} y2={y(avg)} stroke="#59645c" strokeDasharray="4 4" />
          <polyline fill="none" stroke="#1d4a32" strokeWidth="2" points={pts.map((p) => `${x(p.end)},${y(p.rate)}`).join(" ")} />
          {pts.map((p, i) => <circle key={i} cx={x(p.end)} cy={y(p.rate)} r={hover === i ? 6 : 4} fill={hover === i ? "#f5b301" : "#1d4a32"} stroke="#fff" strokeWidth="2" />)}
          {w > 420 && [pts[0], pts.at(-1)!].map((p, i) => <text key={i} x={x(p.end)} y={H - 8} textAnchor={i ? "end" : "start"} fontSize="12" fill="#59645c">{dOnly(p.end).slice(0, 5)}</text>)}
          {pts.map((p, i) => <rect key={"h" + i} x={x(p.end) - 14} y={0} width={28} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
        </svg>
        {h && (
          <div className="absolute pointer-events-none bg-ink text-white text-sm rounded-lg px-3 py-2 shadow-lg" style={{ left: Math.min(Math.max(x(h.end) - 90, 0), w - 180), top: Math.max(y(h.rate) - 78, 0), width: 180 }}>
            <p className="font-bold">{nf(h.rate, dig)} {rateUnit(m)}</p>
            <p>{dOnly(h.start).slice(0, 5)} a {dOnly(h.end).slice(0, 5)}</p>
            <p>{L(h.liters)} em {nf(h.meterDelta, 1)} {meterUnit(m)}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
