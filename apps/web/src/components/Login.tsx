"use client";
import { useState } from "react";
import { ROLE_LABEL, type Role } from "@agrofuel/domain/roles";
import { useDemo } from "@/data/store";
import { ApiError } from "@/data/api";
import { Button, Card, Field, Input } from "./ui";
import { Logo } from "./Shell";

/** Contas fictícias criadas pelo seed do banco de desenvolvimento (npm run db:seed). */
const DEV_ACCOUNTS = [
  ["marina@horizonte.demo", "Administradora · todas as fazendas"],
  ["paulo@horizonte.demo", "Responsável pelo combustível"],
  ["ana@horizonte.demo", "Operadora · só Sítio Boa Vista"],
  ["carlos@vizinha.demo", "Administrador de outra empresa"],
] as const;

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh grid place-items-center bg-paper px-4 py-10">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex justify-center"><Logo /></div>
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useDemo();
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (value: string) => {
    if (!/^\S+@\S+\.\S+$/.test(value)) { setErr("Informe um e-mail válido."); return; }
    setBusy(true); setErr("");
    try { await login(value.trim().toLowerCase()); }
    catch (e) {
      setErr(e instanceof ApiError && e.status === 404 ? "O login de desenvolvimento não está ativo nesta API." : e instanceof Error ? e.message : "Não foi possível entrar.");
    } finally { setBusy(false); }
  };
  return (
    <Frame>
      <Card className="p-6">
        <h1 className="text-2xl font-extrabold mb-1">Entrar</h1>
        <p className="text-muted mb-5">Ambiente de desenvolvimento. Em produção, o acesso será feito pelo Supabase Auth, ainda não configurado.</p>
        <form onSubmit={(e) => { e.preventDefault(); void go(email); }} className="flex flex-col gap-4" noValidate>
          <Field label="E-mail" htmlFor="le" error={err}><Input id="le" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} error={err} /></Field>
          <Button variant="dark" size="lg" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</Button>
        </form>
      </Card>
      <Card className="p-5">
        <p className="font-bold mb-1">Contas fictícias do banco de desenvolvimento</p>
        <p className="text-sm text-muted mb-3">Criadas pelo comando de seed. Servem para ver o que cada papel pode fazer.</p>
        <div className="flex flex-col gap-2">
          {DEV_ACCOUNTS.map(([e, label]) => (
            <button key={e} disabled={busy} onClick={() => void go(e)} className="text-left rounded-xl border border-line px-4 py-2.5 hover:border-muted disabled:opacity-60">
              <span className="font-semibold block">{e}</span><span className="text-sm text-muted">{label}</span>
            </button>
          ))}
        </div>
      </Card>
    </Frame>
  );
}

export function ChooseCompany() {
  const { me, selectCompany, logout } = useDemo();
  if (!me) return null;
  return (
    <Frame>
      <Card className="p-6">
        <h1 className="text-2xl font-extrabold mb-1">Escolha a empresa</h1>
        <p className="text-muted mb-5">Olá, {me.name}. Você tem acesso a mais de uma empresa.</p>
        {me.companies.length ? (
          <div className="flex flex-col gap-2">
            {me.companies.map((c) => (
              <button key={c.id} onClick={() => selectCompany(c.id)} className="text-left rounded-xl bg-cab text-cab-ink px-4 py-3 hover:bg-cab-2">
                <span className="font-bold block">{c.name}</span><span className="text-sm text-cab-ink/75">{ROLE_LABEL[c.role as Role] ?? c.role}</span>
              </button>
            ))}
          </div>
        ) : <p className="font-semibold">Você ainda não tem acesso a nenhuma empresa. Peça um convite ao administrador.</p>}
        <Button variant="ghost" className="mt-4" onClick={logout}>Sair</Button>
      </Card>
    </Frame>
  );
}
