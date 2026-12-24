"use client";
// Usuários e acessos (modo conectado): quem entra na empresa, com qual papel e em quais propriedades.
// Ninguém é apagado: o acesso é desativado, e o histórico de quem fez cada registro continua.
import { useCallback, useEffect, useState } from "react";
import { ROLE_LABEL, ROLES, type Role } from "@agrofuel/domain/roles";
import { useDemo } from "@/data/store";
import { useSubmit } from "@/data/useSubmit";
import { toFormError } from "@/data/api";
import { Button, Card, Field, Input, Select, PageHeader, Badge, Sheet, EmptyState } from "@/components/ui";
import { IcMais } from "@/components/icons";

interface Member { id: string; role: Role; active: boolean; allFarms: boolean; farmIds: string[] | null; user: { id: string; email: string; name: string } }

const ROLE_HINT: Record<Role, string> = {
  admin: "Tudo, inclusive usuários e regras da empresa.",
  gestor: "Opera, ajusta estoque, estorna e vê relatórios.",
  responsavel: "Recebe, transfere, mede estoque e abastece.",
  operador: "Só registra abastecimentos.",
  tecnico: "Cadastra e acompanha os dispositivos de automação.",
};

export function Usuarios() {
  const { api, can, state, me } = useDemo();
  const [list, setList] = useState<Member[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<Member | "novo" | null>(null);
  const manage = can("member.manage");

  const load = useCallback(async () => {
    if (!api) return;
    try { setList(await api.get<Member[]>("/members")); setLoadError(""); }
    catch (e) { setLoadError(e instanceof Error ? e.message : "Erro ao carregar"); }
  }, [api]);
  useEffect(() => { const id = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(id); }, [load]);

  if (!can("member.read")) return (<><PageHeader title="Usuários" /><Card><EmptyState title="Sem acesso" text="Seu papel não permite ver os usuários da empresa." /></Card></>);

  const farms = (m: Member) => (m.allFarms || !m.farmIds?.length ? "Todas as propriedades" : m.farmIds.map((id) => state.farms.find((f) => f.id === id)?.name ?? "—").join(", "));

  return (
    <>
      <PageHeader title="Usuários" subtitle="Quem acessa a empresa, com qual papel e em quais propriedades."
        actions={manage ? <Button variant="dark" onClick={() => setEditing("novo")}><IcMais width={18} />Convidar</Button> : undefined} />
      {loadError && <Card className="p-4 mb-4"><p className="text-bad font-semibold">Não foi possível carregar: {loadError}</p><Button size="sm" className="mt-2" onClick={() => void load()}>Tentar de novo</Button></Card>}
      {list === null ? <Card className="p-4 text-muted">Carregando…</Card> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-[15px] min-w-[640px]">
            <thead className="bg-paper text-left text-muted text-sm"><tr><th className="p-3">Pessoa</th><th className="p-3">Papel</th><th className="p-3">Propriedades</th><th className="p-3">Situação</th>{manage && <th className="p-3" />}</tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((m) => (
                <tr key={m.id} className={m.active ? "" : "opacity-60"}>
                  <td className="p-3"><p className="font-semibold">{m.user.name}{m.user.id === me?.id ? " (você)" : ""}</p><p className="text-sm text-muted break-all">{m.user.email}</p></td>
                  <td className="p-3">{ROLE_LABEL[m.role] ?? m.role}</td>
                  <td className="p-3 text-sm">{farms(m)}</td>
                  <td className="p-3">{m.active ? <Badge tone="ok">ativo</Badge> : <Badge>desativado</Badge>}</td>
                  {manage && <td className="p-3 text-right"><Button size="sm" onClick={() => setEditing(m)}>Alterar</Button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <MembroForm key={editing === "novo" ? "novo" : editing?.id ?? "fechado"} value={editing} self={me?.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
    </>
  );
}

function MembroForm({ value, self, onClose, onSaved }: { value: Member | "novo" | null; self?: string; onClose: () => void; onSaved: () => void }) {
  const { api, state, toast } = useDemo();
  const isNew = value === "novo";
  const m = isNew || !value ? null : value;
  const initial = () => ({ name: "", email: "", role: (m?.role ?? "operador") as Role, scope: m && !m.allFarms && m.farmIds?.length ? "algumas" : "todas", farmIds: m?.farmIds ?? [] });
  const [f, setF] = useState(initial);
  const [err, setErr] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const { busy, submit } = useSubmit(setErr);
  const set = (p: Partial<ReturnType<typeof initial>>) => { setF((x) => ({ ...x, ...p })); setErr({}); };
  const isSelf = !!m && m.user.id === self;
  const farmIds = f.scope === "todas" ? (isNew ? undefined : null) : f.farmIds;

  const save = () => {
    if (f.scope === "algumas" && !f.farmIds.length) { setErr({ farmIds: "Escolha ao menos uma propriedade." }); return; }
    submit(() => (isNew
      ? api!.post("/members", { name: f.name, email: f.email, role: f.role, farmIds })
      : api!.patch(`/members/${m!.id}`, { role: f.role, farmIds })).catch((x) => toFormError(x)),
    () => { toast(isNew ? "Convite registrado. A pessoa entra criando a conta com este e-mail." : "Acesso alterado."); onSaved(); });
  };
  const toggle = () => submit(() => api!.patch(`/members/${m!.id}`, { active: !m!.active }).catch((x) => toFormError(x)), () => { toast(m!.active ? "Acesso desativado." : "Acesso reativado."); onSaved(); });

  return (
    <Sheet open={!!value} onClose={onClose} title={isNew ? "Convidar pessoa" : `Acesso de ${m?.user.name ?? ""}`}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save} disabled={busy}>{isNew ? "Convidar" : "Salvar"}</Button></>}>
      {err._ && <p className="text-bad font-semibold mb-3" role="alert">{err._}</p>}
      <div className="flex flex-col gap-4">
        {isNew && <>
          <p className="text-muted">A pessoa entra no AgroFuel criando a conta com este mesmo e-mail. O acesso vale assim que ela entrar.</p>
          <Field label="Nome" required htmlFor="mn" error={err.name}><Input id="mn" value={f.name} onChange={(e) => set({ name: e.target.value })} error={err.name} /></Field>
          <Field label="E-mail" required htmlFor="me" error={err.email}><Input id="me" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} error={err.email} /></Field>
        </>}
        <Field label="Papel" required htmlFor="mr" error={err.role} hint={ROLE_HINT[f.role]}>
          <Select id="mr" value={f.role} disabled={isSelf} onChange={(e) => set({ role: e.target.value as Role })} error={err.role}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
        {isSelf && <p className="text-sm text-muted">Você não pode mudar o próprio papel nem desativar o próprio acesso.</p>}
        <Field label="Propriedades" htmlFor="ms" error={err.farmIds}>
          <Select id="ms" value={f.scope} onChange={(e) => set({ scope: e.target.value })}><option value="todas">Todas as propriedades</option><option value="algumas">Só algumas</option></Select>
        </Field>
        {f.scope === "algumas" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Escolha as propriedades</legend>
            {state.farms.map((farm) => (
              <label key={farm.id} className="flex items-center gap-3 rounded-xl border border-line px-3 min-h-11">
                <input type="checkbox" className="size-5" checked={f.farmIds.includes(farm.id)} onChange={(e) => set({ farmIds: e.target.checked ? [...f.farmIds, farm.id] : f.farmIds.filter((x) => x !== farm.id) })} />{farm.name}
              </label>
            ))}
          </fieldset>
        )}
        {m && !isSelf && (
          <div className="border-t border-line pt-4">
            {confirm
              ? <div className="flex flex-wrap gap-2 items-center"><p className="text-sm w-full">{m.active ? "A pessoa perde o acesso na hora. Os registros dela continuam no histórico." : "A pessoa volta a acessar com o mesmo papel."}</p><Button size="sm" variant={m.active ? "danger" : "primary"} onClick={toggle} disabled={busy}>{m.active ? "Confirmar desativação" : "Confirmar reativação"}</Button><Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancelar</Button></div>
              : <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>{m.active ? "Desativar acesso" : "Reativar acesso"}</Button>}
          </div>
        )}
      </div>
    </Sheet>
  );
}
