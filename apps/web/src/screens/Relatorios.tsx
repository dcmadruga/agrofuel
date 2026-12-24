"use client";
// Relatórios (modo conectado): exportação em CSV (abre no Excel) dos registros do período.
import { useState } from "react";
import { useDemo } from "@/data/store";
import { ApiError } from "@/data/api";
import { Button, Card, Field, Input, Select, PageHeader, EmptyState } from "@/components/ui";

const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const LIMIT = 1000;

export function Relatorios() {
  const { api, can, state, farmId, toast } = useDemo();
  const [from, setFrom] = useState(day(-30));
  const [to, setTo] = useState(day());
  const [tankId, setTankId] = useState("");
  const [busy, setBusy] = useState("");
  if (!can("report.read")) return (<><PageHeader title="Relatórios" /><Card><EmptyState title="Sem acesso" text="Seu papel não permite exportar relatórios." /></Card></>);

  const tanks = state.tanks.filter((t) => farmId === "all" || t.farmId === farmId);
  const farmLabel = farmId === "all" ? "todas as propriedades" : state.farms.find((f) => f.id === farmId)?.name ?? "";
  const valid = from && to && from <= to;
  const query = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ format: "csv", limit: String(LIMIT), from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59`).toISOString(), ...extra });
    if (farmId !== "all") q.set("farmId", farmId);
    return q.toString();
  };
  const get = async (id: string, path: string, file: string) => {
    if (!api || !valid) return;
    setBusy(id);
    try { await api.download(path, `${file}-${from}-a-${to}.csv`); }
    catch (e) { toast(e instanceof ApiError && e.status === 0 ? "Sem internet. Tente de novo quando a conexão voltar." : e instanceof Error ? e.message : "Não foi possível exportar.", "erro"); }
    finally { setBusy(""); }
  };
  const items = [
    { id: "ab", title: "Abastecimentos", text: "Data, máquina, operador, bomba, litros, leitura, tanque cheio, origem (manual, offline, automação) e estornos.", path: `/refuelings?${query()}`, file: "abastecimentos", needs: "" },
    { id: "co", title: "Compras e recebimentos", text: "Fornecedor, documento, litros comprados e recebidos, preço, total e divergências.", path: `/purchases?${query()}`, file: "compras", needs: "" },
    { id: "ex", title: "Extrato de tanque", text: "Cada entrada e saída do tanque escolhido, com o saldo depois de cada movimento.", path: `/stock/movements?${query({ tankId })}`, file: "extrato-tanque", needs: tankId ? "" : "Escolha o tanque." },
  ];
  return (
    <>
      <PageHeader title="Relatórios" subtitle={`Exportação em CSV para abrir no Excel · ${farmLabel}`} />
      <Card className="p-4 mb-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Field label="De" htmlFor="rf"><Input id="rf" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Até" htmlFor="rto" error={valid ? undefined : "A data final precisa ser depois da inicial."}><Input id="rto" type="date" value={to} min={from} max={day()} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Tanque (para o extrato)" htmlFor="rtk"><Select id="rtk" value={tankId} onChange={(e) => setTankId(e.target.value)}><option value="">Selecione</option>{tanks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        </div>
        <p className="text-sm text-muted mt-3">A propriedade segue o seletor do topo. Cada arquivo traz até {LIMIT.toLocaleString("pt-BR")} linhas; para períodos maiores, divida em partes.</p>
      </Card>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {items.map((it) => (
          <Card key={it.id} className="p-4 flex flex-col gap-3">
            <div className="flex-1"><p className="text-lg font-bold">{it.title}</p><p className="text-sm text-muted">{it.text}</p></div>
            {it.needs && <p className="text-sm text-warn">{it.needs}</p>}
            <Button variant="dark" disabled={!valid || !!it.needs || busy === it.id} onClick={() => void get(it.id, it.path, it.file)}>{busy === it.id ? "Gerando…" : "Baixar CSV"}</Button>
          </Card>
        ))}
      </div>
      <p className="text-sm text-muted mt-4">Consumo por máquina e custo por litro estão na tela <a href="#consumo" className="underline underline-offset-2">Consumo</a>.</p>
    </>
  );
}
