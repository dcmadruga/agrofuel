"use client";
import { useMemo, useState } from "react";
import { useDemo, useScoped, personName } from "@/data/store";
import { validateRefuel, type RefuelInput } from "@/data/commands";
import { useSubmit } from "@/data/useSubmit";
import { lastMeter, meterUnit } from "@/domain/consumption";
import { balancesByTank } from "@/domain/stock";
import { L, nf, dt, daysAgo } from "@/domain/format";
import type { Refueling } from "@/domain/types";
import { Button, Card, Field, Input, Select, Textarea, PageHeader, Segmented, Badge, Sheet, EmptyState, cx } from "@/components/ui";
import { IcOk, IcBomba, IcAlerta, IcSetaCurva, IcTrator } from "@/components/icons";

type Tab = "novo" | "historico";

export function Abastecimento() {
  const [tab, setTab] = useState<Tab>("novo");
  return (
    <>
      <PageHeader title="Abastecimento" subtitle="Registro manual. Eventos de medidores entram pela Automação."
        actions={<Segmented label="Seção" value={tab} onChange={setTab} options={[{ value: "novo", label: "Registrar" }, { value: "historico", label: "Histórico" }]} />} />
      <FilaOffline />
      {tab === "novo" ? <NovoAbastecimento onHistory={() => setTab("historico")} /> : <Historico />}
    </>
  );
}

const blank = (): RefuelInput & { litersTxt: string; meterTxt: string } => ({ machineId: "", operatorId: "", pumpId: "", liters: null, meter: null, fullTank: true, activityId: "", notes: "", meterJustification: "", balanceJustification: "", litersTxt: "", meterTxt: "" });
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));

function NovoAbastecimento({ onHistory }: { onHistory: () => void }) {
  const { state, actions, toast, can, mode } = useDemo();
  const sc = useScoped();
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [done, setDone] = useState<Refueling | null>(null);
  const [queued, setQueued] = useState(false);
  const [q, setQ] = useState("");
  const bal = useMemo(() => balancesByTank(state), [state]);

  const machines = sc.machines.filter((m) => m.active);
  const shown = machines.filter((m) => !q || `${m.code} ${m.name}`.toLowerCase().includes(q.toLowerCase()));
  const machine = state.machines.find((m) => m.id === f.machineId);
  const pumps = sc.pumps.filter((p) => !machine || p.farmId === machine.farmId);
  const ops = sc.operators.filter((o) => !machine || o.farmIds.includes(machine.farmId));
  const last = machine ? lastMeter(machine, state.refuelings) : 0;
  const input: RefuelInput = { ...f, liters: num(f.litersTxt), meter: num(f.meterTxt) };
  const { warnings, overBalance } = validateRefuel(state, input);
  const showJust = machine && machine.meterType !== "nenhum" && input.meter != null && input.meter < last;

  const { busy, submit } = useSubmit((e) => { setErrors(e); setReview(false); });
  /** Sugere a bomba da fazenda com o mesmo combustível cujo tanque tem mais saldo. */
  const suggestPump = (farm: string, product: string) =>
    state.pumps
      .filter((p) => p.farmId === farm && state.tanks.find((t) => t.id === p.tankId)?.productId === product)
      .sort((a, b) => (bal[b.tankId] ?? 0) - (bal[a.tankId] ?? 0))[0]?.id ?? "";
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setErrors((e) => { const n = { ...e }; for (const k of Object.keys(patch)) delete n[k.replace("Txt", "")]; return n; }); };

  if (!can("refueling.create")) {
    return <Card><EmptyState icon={<IcBomba />} title="Seu papel não registra abastecimentos" text="Você pode consultar o histórico. Para registrar, peça ao administrador da empresa." action={<Button onClick={onHistory}>Ver histórico</Button>} /></Card>;
  }
  if (!machines.length || !sc.pumps.length) {
    return <Card><EmptyState icon={<IcBomba />} title="Ainda não dá para registrar abastecimentos" text="É preciso ter ao menos uma máquina ativa e uma bomba ligada a um tanque nesta propriedade." action={<a className="font-semibold text-info" href={mode === "api" && !sc.pumps.length ? "#cadastros" : "#maquinas"}>{mode === "api" && !sc.pumps.length ? "Ir para Cadastros" : "Ir para Máquinas"}</a>} /></Card>;
  }

  if (done) {
    const m = state.machines.find((x) => x.id === done.machineId)!;
    const p = state.pumps.find((x) => x.id === done.pumpId)!;
    const t = state.tanks.find((x) => x.id === done.tankId)!;
    return (
      <Card className="p-6 max-w-xl">
        {queued ? (
          <div className="flex items-center gap-3 text-warn"><IcAlerta width={32} height={32} /><h2 className="text-2xl font-extrabold">Guardado neste aparelho</h2></div>
        ) : (
          <div className="flex items-center gap-3 text-ok"><IcOk width={32} height={32} /><h2 className="text-2xl font-extrabold">Abastecimento registrado</h2></div>
        )}
        {queued && <p className="mt-2 text-[15px]">Sem internet agora. O registro será enviado sozinho quando a conexão voltar, sem risco de duplicar. Até lá, ele não aparece no saldo nem no histórico.</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 mt-5 text-[15px]">
          <dt className="text-muted">Máquina</dt><dd className="font-semibold">{m.code} · {m.name}</dd>
          <dt className="text-muted">Quantidade</dt><dd className="font-semibold tnum">{L(done.liters)} {done.fullTank ? "(tanque cheio)" : "(parcial)"}</dd>
          {done.meter != null && <><dt className="text-muted">Medidor</dt><dd className="tnum">{nf(done.meter, 1)} {meterUnit(m)}</dd></>}
          <dt className="text-muted">Origem</dt><dd>{p.name} · {t.name}</dd>
          {!queued && <><dt className="text-muted">Saldo do tanque</dt><dd className="tnum">{L(bal[t.id])}</dd></>}
          <dt className="text-muted">Data</dt><dd>{dt(done.at)}</dd>
          <dt className="text-muted">{queued ? "Código na fila" : "Registro"}</dt><dd className="font-mono text-sm break-all">{done.id}</dd>
        </dl>
        {!queued && <p className="text-sm text-muted mt-4">Saída de estoque gravada junto com o abastecimento. Para corrigir, use o estorno no histórico.</p>}
        <div className="flex flex-wrap gap-2 mt-6">
          <Button variant="primary" size="lg" onClick={() => { setDone(null); setF(blank()); }}>Novo abastecimento</Button>
          <Button size="lg" onClick={onHistory}>Ver histórico</Button>
        </div>
      </Card>
    );
  }

  const tryReview = () => {
    const { errors } = validateRefuel(state, input);
    if (showJust && !f.meterJustification?.trim()) errors.meter = errors.meter ?? "Informe a justificativa.";
    setErrors(errors);
    if (Object.keys(errors).length) { toast("Revise os campos destacados.", "erro"); return; }
    setReview(true);
  };
  const confirm = () => submit(() => actions.addRefuel(input), ({ id, queued }) => {
    setReview(false);
    setQueued(!!queued);
    setDone({ ...input, id, at: new Date().toISOString(), tankId: state.pumps.find((p) => p.id === f.pumpId)!.tankId, liters: input.liters!, fullTank: f.fullTank, status: "confirmado" } as unknown as Refueling);
    toast(queued ? "Sem internet: abastecimento guardado neste aparelho." : "Abastecimento registrado.");
  });

  const pump = state.pumps.find((p) => p.id === f.pumpId);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_22rem] gap-4 items-start">
      <Card className="p-4 md:p-6">
        <form onSubmit={(e) => { e.preventDefault(); tryReview(); }} noValidate className="flex flex-col gap-6">
          <fieldset>
            <legend className="text-[15px] font-semibold mb-2">Máquina <span className="text-bad">*</span></legend>
            {machines.length > 6 && <Input placeholder="Buscar por código ou nome" value={q} onChange={(e) => setQ(e.target.value)} className="mb-2" aria-label="Buscar máquina" />}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Máquina">
              {shown.map((m) => (
                <button type="button" role="radio" aria-checked={f.machineId === m.id} key={m.id}
                  onClick={() => set({ machineId: m.id, pumpId: suggestPump(m.farmId, m.productId), operatorId: "" })}
                  className={cx("text-left rounded-xl border-2 p-3 min-h-[76px]", f.machineId === m.id ? "border-cab bg-cab text-cab-ink" : "border-line bg-white hover:border-muted")}>
                  <span className="block text-lg font-extrabold leading-tight">{m.code}</span>
                  <span className={cx("block text-sm leading-snug", f.machineId === m.id ? "text-cab-ink/80" : "text-muted")}>{m.name}</span>
                </button>
              ))}
            </div>
            {errors.machineId && <p role="alert" className="text-sm font-medium text-bad mt-1.5">{errors.machineId}</p>}
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Operador" required htmlFor="op" error={errors.operatorId}>
              <Select id="op" value={f.operatorId} onChange={(e) => set({ operatorId: e.target.value })} error={errors.operatorId}>
                <option value="">Selecione</option>
                {ops.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </Field>
            <Field label="Bomba / tanque de origem" required htmlFor="pump" error={errors.pumpId} hint={pump ? `Saldo no ${state.tanks.find((t) => t.id === pump.tankId)?.name}: ${L(bal[pump.tankId])}` : undefined}>
              <Select id="pump" value={f.pumpId} onChange={(e) => set({ pumpId: e.target.value })} error={errors.pumpId}>
                <option value="">Selecione</option>
                {pumps.map((p) => { const t = state.tanks.find((x) => x.id === p.tankId)!; return <option key={p.id} value={p.id}>{p.name} · {t.name} ({state.products.find((x) => x.id === t.productId)?.name})</option>; })}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Quantidade (litros)" required htmlFor="lt" error={errors.liters} hint={machine ? `Tanque da máquina: ${L(machine.tankCapacity)}` : undefined}>
              <Input id="lt" inputMode="decimal" placeholder="0" value={f.litersTxt} onChange={(e) => set({ litersTxt: e.target.value })} error={errors.liters} className="!text-2xl font-bold tnum !min-h-14" />
            </Field>
            {machine?.meterType !== "nenhum" ? (
              <Field label={machine?.meterType === "hodometro" ? "Hodômetro (km)" : "Horímetro (h)"} required htmlFor="mt" error={errors.meter} hint={machine ? `Última leitura: ${nf(last, 1)} ${meterUnit(machine)}` : "Selecione a máquina"}>
                <Input id="mt" inputMode="decimal" placeholder={machine ? nf(last, 1) : ""} value={f.meterTxt} onChange={(e) => set({ meterTxt: e.target.value })} error={errors.meter} disabled={!machine} className="!text-2xl font-bold tnum !min-h-14" />
              </Field>
            ) : <div className="text-sm text-muted self-end pb-3">Esta máquina não tem medidor. A leitura não é pedida.</div>}
          </div>

          {showJust && (
            <Field label="Justificativa da leitura menor" required htmlFor="just" hint="Fica registrada na auditoria.">
              <Textarea id="just" value={f.meterJustification} onChange={(e) => set({ meterJustification: e.target.value })} placeholder="Ex.: horímetro trocado na manutenção" />
            </Field>
          )}
          {overBalance && (
            <Field label="Justificativa para abastecer acima do saldo" required htmlFor="bj" error={errors.balanceJustification} hint="Liberado pela regra de estoque da fazenda. Fica registrado na auditoria.">
              <Textarea id="bj" value={f.balanceJustification} onChange={(e) => set({ balanceJustification: e.target.value })} error={errors.balanceJustification} placeholder="Ex.: recebimento de hoje ainda não lançado" />
            </Field>
          )}
          {warnings.map((w) => <p key={w} className="flex gap-2 rounded-xl bg-warn-bg text-warn p-3 font-medium"><IcAlerta className="shrink-0" />{w}</p>)}

          <label className="flex items-center gap-3 rounded-xl border border-line p-3 cursor-pointer min-h-14">
            <input type="checkbox" checked={f.fullTank} onChange={(e) => set({ fullTank: e.target.checked })} className="size-6 accent-[#143423]" />
            <span><span className="font-semibold block">Completou o tanque</span><span className="text-sm text-muted">Usado no cálculo de consumo por ciclo de tanque cheio.</span></span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Atividade (opcional)" htmlFor="act">
              <Select id="act" value={f.activityId} onChange={(e) => set({ activityId: e.target.value })}>
                <option value="">Não informada</option>
                {state.activities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
            <Field label="Observações (opcional)" htmlFor="obs">
              <Input id="obs" value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
            </Field>
          </div>

          <div className="sticky bottom-[84px] md:bottom-0 -mx-4 md:mx-0 px-4 md:px-0 py-3 bg-card/95 backdrop-blur border-t md:border-0 border-line flex gap-2">
            <Button type="submit" variant="primary" size="lg" className="flex-1 md:flex-none"><span className="sm:hidden">Revisar</span><span className="hidden sm:inline">Revisar e confirmar</span></Button>
            <Button type="button" size="lg" variant="ghost" onClick={() => { setF(blank()); setErrors({}); }}>Limpar</Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 hidden lg:block">
        <h2 className="font-bold mb-2">Como o registro é validado</h2>
        <ul className="text-sm text-muted list-disc pl-5 flex flex-col gap-1.5">
          <li>Acima do saldo calculado: bloqueia ou libera com justificativa, conforme a regra da fazenda (Estoque, Regras).</li>
          <li>Combustível da bomba precisa ser o mesmo da máquina.</li>
          <li>Leitura menor que a anterior só com justificativa.</li>
          <li>Registro confirmado não é apagado: correção é por estorno.</li>
        </ul>
      </Card>

      <Sheet open={review} onClose={() => setReview(false)} title="Confirmar abastecimento"
        footer={<><Button onClick={() => setReview(false)}>Voltar e editar</Button><Button variant="primary" onClick={confirm} disabled={busy}>{busy ? "Gravando…" : "Confirmar"}</Button></>}>
        {machine && pump && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
            <dt className="text-muted">Máquina</dt><dd className="font-semibold">{machine.code} · {machine.name}</dd>
            <dt className="text-muted">Operador</dt><dd>{state.operators.find((o) => o.id === f.operatorId)?.name}</dd>
            <dt className="text-muted">Origem</dt><dd>{pump.name} · {state.tanks.find((t) => t.id === pump.tankId)?.name}</dd>
            <dt className="text-muted">Quantidade</dt><dd className="text-2xl font-extrabold tnum">{L(input.liters ?? 0)}</dd>
            {machine.meterType !== "nenhum" && <><dt className="text-muted">Medidor</dt><dd className="tnum">{nf(input.meter ?? 0, 1)} {meterUnit(machine)} <span className="text-muted">(+{nf((input.meter ?? 0) - last, 1)})</span></dd></>}
            <dt className="text-muted">Tanque cheio</dt><dd>{f.fullTank ? "Sim" : "Não"}</dd>
            <dt className="text-muted">Saldo após</dt><dd className={cx("tnum", bal[pump.tankId] - (input.liters ?? 0) < 0 && "text-bad font-bold")}>{L(bal[pump.tankId] - (input.liters ?? 0))}</dd>
            {overBalance && <><dt className="text-muted">Liberação</dt><dd>{f.balanceJustification}</dd></>}
          </dl>
        )}
      </Sheet>
    </div>
  );
}

function Historico() {
  const { state, actions, toast, can } = useDemo();
  const sc = useScoped();
  const [machine, setMachine] = useState("");
  const [op, setOp] = useState("");
  const [period, setPeriod] = useState("30");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<Refueling | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [limit, setLimit] = useState(25);

  const rows = useMemo(() => {
    const from = period === "all" ? "" : daysAgo(+period);
    return sc.refuelings
      .filter((r) => (!machine || r.machineId === machine) && (!op || r.operatorId === op) && (!status || r.status === status) && r.at >= from)
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [sc.refuelings, machine, op, period, status]);
  const total = rows.filter((r) => r.status === "confirmado").reduce((s, r) => s + r.liters, 0);
  const current = open ? state.refuelings.find((r) => r.id === open.id) ?? open : null;

  const { busy, submit } = useSubmit((e) => setErr(e.reason ?? Object.values(e)[0] ?? ""));
  const doReverse = () => submit(() => actions.reverseRefuel(current!.id, reason), () => { toast("Estorno registrado. A quantidade voltou ao saldo do tanque."); setReason(""); setErr(""); });
  const clear = () => { setMachine(""); setOp(""); setPeriod("30"); setStatus(""); };

  return (
    <>
      <Card className="p-4 mb-4">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <Field label="Máquina" htmlFor="hm"><Select id="hm" value={machine} onChange={(e) => setMachine(e.target.value)}><option value="">Todas</option>{sc.machines.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</Select></Field>
          <Field label="Operador" htmlFor="ho"><Select id="ho" value={op} onChange={(e) => setOp(e.target.value)}><option value="">Todos</option>{sc.operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
          <Field label="Período" htmlFor="hp"><Select id="hp" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="all">Tudo</option></Select></Field>
          <Field label="Situação" htmlFor="hs"><Select id="hs" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas</option><option value="confirmado">Confirmado</option><option value="estornado">Estornado</option></Select></Field>
          <Button variant="ghost" onClick={clear} className="col-span-2 md:col-span-1">Limpar filtros</Button>
        </div>
      </Card>
      <p className="text-sm text-muted mb-2">{rows.length} registro(s) · {L(total)} confirmados</p>
      <Card className="overflow-hidden">
        {rows.length ? (
          <>
            <table className="w-full text-[15px]">
              <thead className="hidden md:table-header-group bg-paper text-left text-sm text-muted">
                <tr><th className="p-3">Data</th><th className="p-3">Máquina</th><th className="p-3">Operador</th><th className="p-3">Origem</th><th className="p-3 text-right">Medidor</th><th className="p-3 text-right">Litros</th><th className="p-3">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, limit).map((r) => {
                  const m = state.machines.find((x) => x.id === r.machineId)!;
                  return (
                    <tr key={r.id} onClick={() => { setOpen(r); setReason(""); setErr(""); }} className="cursor-pointer hover:bg-paper grid grid-cols-[1fr_auto] md:table-row px-4 py-3 md:p-0">
                      <td className="md:p-3 text-sm md:text-[15px] text-muted md:text-ink order-2 md:order-none col-span-1">{dt(r.at)}</td>
                      <td className="md:p-3 font-semibold order-1 md:order-none"><button className="text-left hover:underline">{m.code} · {m.name}</button></td>
                      <td className="md:p-3 hidden md:table-cell">{state.operators.find((o) => o.id === r.operatorId)?.name}</td>
                      <td className="md:p-3 hidden md:table-cell">{state.pumps.find((p) => p.id === r.pumpId)?.name}</td>
                      <td className="md:p-3 hidden md:table-cell text-right tnum">{r.meter != null ? `${nf(r.meter, 1)} ${meterUnit(m)}` : "—"}</td>
                      <td className={cx("md:p-3 text-right tnum font-bold order-1 md:order-none", r.status === "estornado" && "line-through text-muted")}>{L(r.liters)}</td>
                      <td className="md:p-3 order-2 md:order-none text-right md:text-left"><span className="inline-flex flex-wrap gap-1 justify-end">{r.status === "estornado" ? <Badge tone="bad">estornado</Badge> : r.fullTank ? <Badge tone="ok">tanque cheio</Badge> : <Badge>parcial</Badge>}{r.balanceOverride && <Badge tone="warn">acima do saldo</Badge>}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > limit && <div className="p-3 border-t border-line text-center"><Button variant="ghost" onClick={() => setLimit((l) => l + 25)}>Mostrar mais ({rows.length - limit} restantes)</Button></div>}
          </>
        ) : <EmptyState icon={<IcTrator />} title="Nenhum abastecimento encontrado" text="Ajuste os filtros ou registre um novo abastecimento." action={<Button onClick={clear}>Limpar filtros</Button>} />}
      </Card>

      <Sheet open={!!current} onClose={() => setOpen(null)} title="Detalhes do abastecimento"
        footer={current?.status === "confirmado" && can("refueling.reverse") ? <Button variant="danger" onClick={doReverse} disabled={busy}><IcSetaCurva width={18} />{busy ? "Estornando…" : "Estornar"}</Button> : undefined}>
        {current && (() => {
          const m = state.machines.find((x) => x.id === current.machineId)!;
          return (
            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
                <dt className="text-muted">Máquina</dt><dd className="font-semibold"><a className="hover:underline" href={`#maquina-${m.id}`}>{m.code} · {m.name}</a></dd>
                <dt className="text-muted">Data</dt><dd>{dt(current.at)}</dd>
                <dt className="text-muted">Operador</dt><dd>{state.operators.find((o) => o.id === current.operatorId)?.name}</dd>
                <dt className="text-muted">Origem</dt><dd>{state.pumps.find((p) => p.id === current.pumpId)?.name} · {state.tanks.find((t) => t.id === current.tankId)?.name}</dd>
                <dt className="text-muted">Quantidade</dt><dd className="font-bold tnum">{L(current.liters)} {current.fullTank ? "(tanque cheio)" : "(parcial)"}</dd>
                {current.meter != null && <><dt className="text-muted">Medidor</dt><dd className="tnum">{nf(current.meter, 1)} {meterUnit(m)}</dd></>}
                <dt className="text-muted">Atividade</dt><dd>{state.activities.find((a) => a.id === current.activityId)?.name ?? "Não informada"}</dd>
                <dt className="text-muted">Origem do registro</dt><dd>Manual</dd>
                {current.meterJustification && <><dt className="text-muted">Justificativa</dt><dd>{current.meterJustification}</dd></>}
                {current.notes && <><dt className="text-muted">Observações</dt><dd>{current.notes}</dd></>}
                {current.balanceOverride && <><dt className="text-muted">Acima do saldo</dt><dd className="text-warn">Saldo do tanque era {L(current.balanceOverride.balanceBefore)}. Motivo: {current.balanceOverride.justification}</dd></>}
              </dl>
              {current.status === "estornado" && current.reversal ? (
                <div className="rounded-xl bg-bad-bg text-bad p-3">
                  <p className="font-bold">Estornado em {dt(current.reversal.at)} por {personName(state, current.reversal.byId)}</p>
                  <p className="text-sm mt-1">{current.reversal.reason}</p>
                  <p className="text-sm mt-1">O registro original é mantido; um movimento de estorno devolveu {L(current.liters)} ao tanque.</p>
                </div>
              ) : !can("refueling.reverse") ? (
                <p className="text-sm text-muted">Correções são feitas por estorno, por gestor ou administrador. O registro original sempre fica no histórico.</p>
              ) : (
                <Field label="Motivo do estorno" htmlFor="rs" error={err} hint="Obrigatório. O registro original continua no histórico.">
                  <Textarea id="rs" value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} error={err} placeholder="Ex.: quantidade digitada errada" />
                </Field>
              )}
            </div>
          );
        })()}
      </Sheet>
    </>
  );
}

/** Abastecimentos guardados neste aparelho sem internet (modo conectado). */
function FilaOffline() {
  const { mode, queue, online, syncing, syncNow, discardQueued, toast } = useDemo();
  const [confirmId, setConfirmId] = useState("");
  if (mode !== "api" || !queue.length) return null;
  const pending = queue.filter((q) => q.status === "pendente").length;
  return (
    <Card className="p-4 mb-4 border-2 border-warn/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-lg">Fila deste aparelho</h2>
          <p className="text-sm text-muted">{pending ? `${pending} aguardando envio. ` : ""}{online ? "Envio automático quando o servidor responder." : "Sem internet: envio automático quando a conexão voltar."}</p>
        </div>
        {pending > 0 && <Button size="sm" variant="dark" disabled={syncing} onClick={() => void syncNow()}>{syncing ? "Enviando…" : "Enviar agora"}</Button>}
      </div>
      <ul className="mt-3 divide-y divide-line">
        {queue.map((q) => (
          <li key={q.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">{q.summary.machine} · {L(q.summary.liters)} <span className="text-sm text-muted font-normal">· {q.summary.pump} · {dt(q.createdAt)}</span></p>
              {q.status === "recusado"
                ? <p className="text-sm text-bad">Recusado pelo servidor: {q.error}{q.fields && Object.values(q.fields).length ? ` (${Object.values(q.fields).join("; ")})` : ""}. Corrija o motivo (ex.: saldo, regra da fazenda) e registre de novo, ou descarte.</p>
                : <p className="text-sm text-muted">Aguardando envio</p>}
            </div>
            <span className="flex items-center gap-2">
              {q.status === "recusado" ? <Badge tone="bad">recusado</Badge> : <Badge tone="warn">na fila</Badge>}
              {confirmId === q.id
                ? <><Button size="sm" variant="danger" onClick={() => { void discardQueued(q.id).then(() => toast("Registro descartado da fila.")); setConfirmId(""); }}>Confirmar descarte</Button><Button size="sm" variant="ghost" onClick={() => setConfirmId("")}>Manter</Button></>
                : <Button size="sm" variant="ghost" onClick={() => setConfirmId(q.id)}>Descartar</Button>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
