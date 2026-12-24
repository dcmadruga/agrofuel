"use client";
import { useEffect, useState } from "react";
import { ROLE_LABEL, type Role } from "@agrofuel/domain/roles";
import { useDemo } from "@/data/store";
import { Api, ApiError, loadSession as loadSessionSafe } from "@/data/api";
import { SUPABASE_AUTH, freshToken, signUp, sendPasswordReset, updatePassword, onPasswordRecovery } from "@/data/auth";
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
  return SUPABASE_AUTH ? <LoginSupabase /> : <LoginDev />;
}

/** Login de produção: e-mail e senha no Supabase Auth. */
function LoginSupabase() {
  const { login, signedIn } = useDemo();
  const [mode, setMode] = useState<"entrar" | "criar" | "esqueci" | "nova-senha">("entrar");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => onPasswordRecovery(() => { setMode("nova-senha"); setInfo(""); setErr({}); }), []);
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr({}); };
  const go = async () => {
    const e: Record<string, string> = {};
    const email = f.email.trim().toLowerCase();
    if (mode !== "nova-senha" && !/^\S+@\S+\.\S+$/.test(email)) e.email = "Informe um e-mail válido.";
    if ((mode === "entrar") && !f.password) e.password = "Informe a senha.";
    if ((mode === "criar" || mode === "nova-senha") && f.password.length < 8) e.password = "Use pelo menos 8 caracteres.";
    if (mode === "criar" && f.name.trim().length < 2) e.name = "Informe seu nome.";
    if (Object.keys(e).length) { setErr(e); return; }
    setBusy(true); setInfo("");
    try {
      if (mode === "entrar") await login(email, f.password);
      else if (mode === "criar") {
        const s = await signUp(f.name.trim(), email, f.password);
        if (s) await signedIn(s); else { setInfo("Enviamos um link de confirmação para o seu e-mail. Abra o link e depois entre com a senha."); setMode("entrar"); }
      } else if (mode === "esqueci") { await sendPasswordReset(email); setInfo("Se houver conta com este e-mail, enviamos um link para criar uma nova senha."); }
      else { await updatePassword(f.password); setInfo("Senha alterada."); window.location.replace(window.location.pathname); }
    } catch (x) { setErr({ _: x instanceof Error ? x.message : "Não foi possível continuar." }); }
    finally { setBusy(false); }
  };
  const title = { entrar: "Entrar", criar: "Criar conta", esqueci: "Esqueci a senha", "nova-senha": "Nova senha" }[mode];
  const action = { entrar: "Entrar", criar: "Criar conta", esqueci: "Enviar link", "nova-senha": "Salvar nova senha" }[mode];
  return (
    <Frame>
      <Card className="p-6">
        <h1 className="text-2xl font-extrabold mb-4">{title}</h1>
        {info && <p className="rounded-xl bg-ok-bg text-ok p-3 mb-4 font-semibold">{info}</p>}
        {err._ && <p className="rounded-xl bg-bad-bg text-bad p-3 mb-4 font-semibold" role="alert">{err._}</p>}
        <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="flex flex-col gap-4" noValidate>
          {mode === "criar" && <Field label="Nome" htmlFor="ln" error={err.name}><Input id="ln" autoComplete="name" value={f.name} onChange={(e) => set({ name: e.target.value })} error={err.name} /></Field>}
          {mode !== "nova-senha" && <Field label="E-mail" htmlFor="le" error={err.email}><Input id="le" type="email" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value })} error={err.email} /></Field>}
          {mode !== "esqueci" && <Field label={mode === "nova-senha" ? "Nova senha" : "Senha"} htmlFor="lp" error={err.password}><Input id="lp" type="password" autoComplete={mode === "entrar" ? "current-password" : "new-password"} value={f.password} onChange={(e) => set({ password: e.target.value })} error={err.password} /></Field>}
          <Button variant="dark" size="lg" type="submit" disabled={busy}>{busy ? "Aguarde…" : action}</Button>
        </form>
        <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 text-sm font-semibold">
          {mode !== "entrar" && <button className="underline underline-offset-2" onClick={() => { setMode("entrar"); setErr({}); setInfo(""); }}>Voltar para Entrar</button>}
          {mode === "entrar" && <button className="underline underline-offset-2" onClick={() => { setMode("esqueci"); setErr({}); setInfo(""); }}>Esqueci a senha</button>}
          {mode === "entrar" && <button className="underline underline-offset-2" onClick={() => { setMode("criar"); setErr({}); setInfo(""); }}>Criar conta</button>}
        </div>
      </Card>
    </Frame>
  );
}

/** Login de desenvolvimento: só e-mail, com as contas fictícias do seed. */
function LoginDev() {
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
        ) : <NovaEmpresa />}
        <Button variant="ghost" className="mt-4" onClick={logout}>Sair</Button>
      </Card>
    </Frame>
  );
}

/** Primeiro acesso sem empresa: criar a própria (vira administrador) ou pedir convite. */
function NovaEmpresa() {
  const { me, signedIn } = useDemo();
  const [name, setName] = useState("");
  const [doc, setDoc] = useState("");
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (name.trim().length < 2) { setErr({ name: "Informe o nome da empresa." }); return; }
    const s = loadSessionSafe();
    if (!s || !me) return;
    setBusy(true); setErr({});
    try {
      const client = new Api(SUPABASE_AUTH ? () => freshToken(s.token) : s.token);
      await client.post("/companies", { name: name.trim(), document: doc.replace(/\D/g, "") || undefined });
      await signedIn(s);
    } catch (x) {
      setErr(x instanceof ApiError && x.fields ? x.fields : { _: x instanceof Error ? x.message : "Não foi possível criar." });
    } finally { setBusy(false); }
  };
  return (
    <div>
      <p className="mb-4">Você ainda não tem acesso a nenhuma empresa. Se a sua empresa já usa o AgroFuel, peça um convite ao administrador. Se não, crie a sua: você será o administrador.</p>
      {err._ && <p className="text-bad font-semibold mb-3" role="alert">{err._}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="flex flex-col gap-4" noValidate>
        <Field label="Nome da empresa" htmlFor="cn" error={err.name}><Input id="cn" value={name} onChange={(e) => { setName(e.target.value); setErr({}); }} error={err.name} /></Field>
        <Field label="CPF ou CNPJ (opcional)" htmlFor="cd" error={err.document}><Input id="cd" inputMode="numeric" value={doc} onChange={(e) => { setDoc(e.target.value); setErr({}); }} error={err.document} /></Field>
        <Button variant="dark" type="submit" disabled={busy}>{busy ? "Criando…" : "Criar empresa"}</Button>
      </form>
    </div>
  );
}
