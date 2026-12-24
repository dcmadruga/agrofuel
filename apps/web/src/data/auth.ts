// Login de produção pelo Supabase Auth. Só é usado quando NEXT_PUBLIC_SUPABASE_URL e
// NEXT_PUBLIC_SUPABASE_ANON_KEY estão definidos; sem eles, o web conectado usa o login de desenvolvimento.
// A chave "anon"/"publishable" é pública por definição: ela só permite pedir login ao Supabase.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const SUPABASE_AUTH = URL !== "" && KEY !== "";

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!SUPABASE_AUTH) throw new Error("Supabase Auth não configurado");
  // PKCE: o retorno dos e-mails (confirmação, nova senha) chega como ?code=, sem ocupar o # das rotas.
  client ??= createClient(URL, KEY, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}

/** Traduz as mensagens do Supabase que a pessoa pode encontrar. */
function pt(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme o e-mail pelo link que enviamos antes de entrar.";
  if (m.includes("already registered")) return "Este e-mail já tem conta. Use Entrar ou Esqueci a senha.";
  if (m.includes("password should be")) return "A senha precisa ter pelo menos 8 caracteres.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "Cadastro fechado. Peça um convite ao administrador da empresa.";
  if (m.includes("rate limit")) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  if (m.includes("fetch")) return "Sem conexão com o servidor de login.";
  return message;
}
async function run<R extends { data: unknown; error: { message: string } | null }>(p: Promise<R>): Promise<Extract<R, { error: null }>["data"]> {
  const r = await p;
  if (r.error) throw new Error(pt(r.error.message));
  return r.data as Extract<R, { error: null }>["data"];
}
const back = () => `${window.location.origin}${window.location.pathname}`;

export async function signIn(email: string, password: string) {
  const d = await run(supabase().auth.signInWithPassword({ email, password }));
  return { token: d.session!.access_token, email: d.user!.email ?? email };
}
/** Devolve a sessão quando o projeto não exige confirmação de e-mail; senão, null (a pessoa confirma pelo link). */
export async function signUp(name: string, email: string, password: string) {
  const d = await run(supabase().auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: back() } }));
  return d.session ? { token: d.session.access_token, email: d.user?.email ?? email } : null;
}
export async function sendPasswordReset(email: string) {
  await run(supabase().auth.resetPasswordForEmail(email, { redirectTo: back() }));
}
export async function updatePassword(password: string) {
  await run(supabase().auth.updateUser({ password }));
}
export async function signOut() {
  await supabase().auth.signOut().catch(() => undefined);
}

/** Sessão atual (renovada automaticamente pelo Supabase), ou null. */
export async function currentSession() {
  const { data } = await supabase().auth.getSession();
  return data.session ? { token: data.session.access_token, email: data.session.user.email ?? "" } : null;
}
/** Token sempre atual para cada chamada à API (o do Supabase expira em 1 h e é renovado sozinho). */
export async function freshToken(fallback: string) {
  try { return (await supabase().auth.getSession()).data.session?.access_token ?? fallback; } catch { return fallback; }
}
/** Chamado quando a pessoa chega pelo link de "esqueci a senha". */
export function onPasswordRecovery(cb: () => void) {
  const { data } = supabase().auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") cb(); });
  return () => data.subscription.unsubscribe();
}
