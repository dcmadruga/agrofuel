"use client";
// Cadastros da operação (modo conectado): produtos, tanques, bombas, operadores, fornecedores e atividades.
// Nada é apagado: registros saem de uso por inativação, preservando o histórico que aponta para eles.
import { useCallback, useEffect, useState } from "react";
import { useDemo } from "@/data/store";
import { ApiError } from "@/data/api";
import { nf } from "@/domain/format";
import { Button, Card, Field, Input, Select, PageHeader, Badge, Sheet, EmptyState } from "@/components/ui";
import { IcMais, IcEngrenagem } from "@/components/icons";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
type Kind = "products" | "tanks" | "pumps" | "operators" | "suppliers" | "activities";
interface FieldSpec { key: string; label: string; type?: "text" | "number" | "select"; required?: boolean; hint?: string; options?: (form: Row) => { value: string; label: string }[] }
interface Spec { title: string; singular: string; empty: string; fields: FieldSpec[]; columns: [string, (r: Row) => string][] }

const MEASUREMENT: Record<string, string> = { manual: "Manual", semiautomatica: "Semiautomática", automatica: "Automática (via Automação)" };

export function Cadastros() {
  const { api, state, can, reload, toast } = useDemo();
  const [kind, setKind] = useState<Kind>("tanks");
  const [lists, setLists] = useState<Partial<Record<Kind, Row[]>>>({});
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState("");
  const manage = can("catalog.manage");

  const fetchAll = useCallback(async () => {
    if (!api) return;
    try {
      const kinds: Kind[] = ["products", "tanks", "pumps", "operators", "suppliers", "activities"];
      const res = await Promise.all(kinds.map((k) => api.get<Row[]>(`/${k}`)));
      setLists(Object.fromEntries(kinds.map((k, i) => [k, res[i]])));
      setLoadError("");
    } catch (e) { setLoadError(e instanceof Error ? e.message : "Erro ao carregar"); }
  }, [api]);
  useEffect(() => { const id = window.setTimeout(() => void fetchAll(), 0); return () => window.clearTimeout(id); }, [fetchAll]);

  const farmName = (id?: string | null) => (id ? state.farms.find((f) => f.id === id)?.name ?? "—" : "Todas as propriedades");
  const name = (k: Kind, id: string) => lists[k]?.find((x) => x.id === id)?.name ?? "—";
  const farmOptions = () => state.farms.map((f) => ({ value: f.id, label: f.name }));
  const activeOf = (k: Kind) => (lists[k] ?? []).filter((x) => x.active);

  const specs: Record<Kind, Spec> = {
    tanks: {
      title: "Tanques", singular: "tanque", empty: "Cadastre o produto antes do tanque.",
      fields: [
        { key: "farmId", label: "Propriedade", type: "select", required: true, options: farmOptions },
        { key: "productId", label: "Produto armazenado", type: "select", required: true, options: () => activeOf("products").map((p) => ({ value: p.id, label: p.name })) },
        { key: "name", label: "Nome", required: true, hint: "Ex.: Tanque Sede" },
        { key: "location", label: "Localização" },
        { key: "capacity", label: "Capacidade (L)", type: "number", required: true },
        { key: "minLevel", label: "Nível mínimo para alerta (L)", type: "number" },
      ],
      columns: [["Tanque", (r) => r.name], ["Propriedade", (r) => farmName(r.farmId)], ["Produto", (r) => name("products", r.productId)], ["Capacidade", (r) => `${nf(r.capacity)} L`], ["Saldo", (r) => `${nf(r.balance)} L`]],
    },
    pumps: {
      title: "Bombas", singular: "bomba", empty: "Ligue cada bomba a um tanque da mesma propriedade.",
      fields: [
        { key: "farmId", label: "Propriedade", type: "select", required: true, options: farmOptions },
        { key: "tankId", label: "Tanque de origem", type: "select", required: true, options: (f) => activeOf("tanks").filter((t) => !f.farmId || t.farmId === f.farmId).map((t) => ({ value: t.id, label: t.name })) },
        { key: "name", label: "Nome", required: true, hint: "Ex.: Bomba Sede" },
        { key: "measurement", label: "Medição", type: "select", options: () => [{ value: "manual", label: "Manual" }, { value: "semiautomatica", label: "Semiautomática" }] },
      ],
      columns: [["Bomba", (r) => r.name], ["Propriedade", (r) => farmName(r.farmId)], ["Tanque", (r) => name("tanks", r.tankId)], ["Medição", (r) => MEASUREMENT[r.measurement] ?? r.measurement]],
    },
    products: {
      title: "Produtos", singular: "produto", empty: "Ex.: Diesel S10, Diesel S500.",
      fields: [{ key: "name", label: "Nome", required: true, hint: "Ex.: Diesel S10" }],
      columns: [["Produto", (r) => r.name], ["Unidade", (r) => r.unit]],
    },
    operators: {
      title: "Operadores", singular: "operador", empty: "Pessoas que operam as máquinas. Não precisam ter login.",
      fields: [
        { key: "name", label: "Nome", required: true },
        { key: "document", label: "Documento (opcional)" },
        { key: "farmId", label: "Atua em", type: "select", options: () => [{ value: "", label: "Todas as propriedades" }, ...farmOptions()] },
      ],
      columns: [["Operador", (r) => r.name], ["Atua em", (r) => farmName(r.farmId)]],
    },
    suppliers: {
      title: "Fornecedores", singular: "fornecedor", empty: "Distribuidoras e postos de onde vem o combustível.",
      fields: [{ key: "name", label: "Nome", required: true }, { key: "document", label: "CNPJ ou CPF (só números)" }],
      columns: [["Fornecedor", (r) => r.name], ["Documento", (r) => r.document ?? "—"]],
    },
    activities: {
      title: "Atividades", singular: "atividade", empty: "Ex.: Plantio, Pulverização, Colheita.",
      fields: [{ key: "name", label: "Nome", required: true }],
      columns: [["Atividade", (r) => r.name]],
    },
  };
  const spec = specs[kind];
  const rows = lists[kind] ?? [];

  const toggle = async (r: Row) => {
    if (!api) return;
    setBusyId(r.id);
    try {
      await api.patch(`/${kind}/${r.id}`, { active: !r.active });
      await Promise.all([fetchAll(), reload()]);
      toast(r.active ? "Cadastro inativado. O histórico continua preservado." : "Cadastro reativado.");
    } catch (e) { toast(e instanceof ApiError ? e.message : "Não foi possível alterar.", "erro"); }
    finally { setBusyId(""); }
  };

  return (
    <>
      <PageHeader title="Cadastros" subtitle="Base da operação. Nada é apagado: o que sai de uso é inativado."
        actions={manage ? <Button variant="dark" onClick={() => setOpen(true)}><IcMais width={18} />Novo {spec.singular}</Button> : undefined} />
      <div role="tablist" aria-label="Tipo de cadastro" className="flex gap-2 overflow-x-auto pb-3 -mx-4 px-4 md:mx-0 md:px-0">
        {(Object.keys(specs) as Kind[]).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
            className={kind === k ? "shrink-0 rounded-xl px-4 min-h-11 font-semibold bg-cab text-cab-ink" : "shrink-0 rounded-xl px-4 min-h-11 font-semibold bg-white border border-line"}>
            {specs[k].title}{lists[k] ? ` (${lists[k]!.filter((x) => x.active).length})` : ""}
          </button>
        ))}
      </div>
      {loadError && <Card className="p-4 mb-3 text-bad">Não foi possível carregar: {loadError} <Button size="sm" onClick={() => void fetchAll()}>Tentar de novo</Button></Card>}
      <Card className="overflow-x-auto">
        {rows.length ? (
          <table className="w-full text-[15px] min-w-[560px]">
            <thead className="bg-paper text-left text-sm text-muted"><tr>{spec.columns.map(([h]) => <th key={h} className="p-3">{h}</th>)}<th className="p-3">Situação</th>{manage && <th className="p-3" />}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className={r.active ? "" : "text-muted"}>
                  {spec.columns.map(([h, get], i) => <td key={h} className={i === 0 ? "p-3 font-semibold" : "p-3"}>{get(r)}</td>)}
                  <td className="p-3">{r.active ? <Badge tone="ok">ativo</Badge> : <Badge>inativo</Badge>}</td>
                  {manage && <td className="p-3 text-right"><Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => void toggle(r)}>{r.active ? "Inativar" : "Reativar"}</Button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState icon={<IcEngrenagem />} title={`Nenhum ${spec.singular} cadastrado`} text={spec.empty} action={manage ? <Button variant="dark" onClick={() => setOpen(true)}>Cadastrar {spec.singular}</Button> : undefined} />}
      </Card>
      {!manage && <p className="text-sm text-muted mt-2">Somente administrador e gestor alteram cadastros.</p>}
      <NovoCadastro key={kind + String(open)} open={open} kind={kind} spec={spec} onClose={() => setOpen(false)} onSaved={async () => { setOpen(false); await Promise.all([fetchAll(), reload()]); toast(`${spec.singular[0].toUpperCase()}${spec.singular.slice(1)} cadastrado(a).`); }} />
    </>
  );
}

function NovoCadastro({ open, kind, spec, onClose, onSaved }: { open: boolean; kind: Kind; spec: Spec; onClose: () => void; onSaved: () => Promise<void> }) {
  const { api, farmId } = useDemo();
  const [f, setF] = useState<Row>(() => ({ farmId: farmId === "all" ? "" : farmId, measurement: "manual" }));
  const [e, setE] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (p: Row) => { setF((x) => ({ ...x, ...p })); setE((o) => { const n = { ...o }; for (const k of Object.keys(p)) delete n[k]; return n; }); };
  const save = async () => {
    if (!api || busy) return;
    const body: Row = {};
    const errs: Record<string, string> = {};
    for (const fl of spec.fields) {
      const raw = String(f[fl.key] ?? "").trim();
      if (!raw) { if (fl.required) errs[fl.key] = `Informe ${fl.label.toLowerCase()}.`; else if (kind === "operators" && fl.key === "farmId") body.farmId = null; continue; }
      body[fl.key] = fl.type === "number" ? Number(raw.replace(/\./g, "").replace(",", ".")) : raw;
    }
    if (Object.keys(errs).length) { setE(errs); return; }
    setBusy(true);
    try { await api.post(`/${kind}`, body); await onSaved(); }
    catch (x) {
      if (x instanceof ApiError) setE(x.fields && Object.keys(x.fields).length ? x.fields : { [spec.fields[0].key]: x.message });
      else setE({ [spec.fields[0].key]: "Não foi possível salvar. Nada foi gravado." });
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Novo ${spec.singular}`} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={() => void save()} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button></>}>
      <div className="flex flex-col gap-4">
        {spec.fields.map((fl) => (
          <Field key={fl.key} label={fl.label} required={fl.required} htmlFor={`c-${fl.key}`} error={e[fl.key]} hint={fl.hint}>
            {fl.type === "select"
              ? <Select id={`c-${fl.key}`} value={f[fl.key] ?? ""} onChange={(x) => set({ [fl.key]: x.target.value, ...(fl.key === "farmId" ? { tankId: "" } : {}) })} error={e[fl.key]}>
                  {fl.required && <option value="">Selecione</option>}
                  {fl.options!(f).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              : <Input id={`c-${fl.key}`} inputMode={fl.type === "number" ? "decimal" : undefined} value={f[fl.key] ?? ""} onChange={(x) => set({ [fl.key]: x.target.value })} error={e[fl.key]} />}
          </Field>
        ))}
      </div>
    </Sheet>
  );
}
