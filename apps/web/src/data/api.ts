// Cliente HTTP da API v1. Só é usado quando NEXT_PUBLIC_API_URL está definido (modo real).
import { ValidationError } from "./commands";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const API_MODE = API_URL !== "";

export const isNetworkError = (e: unknown) => e instanceof ApiError && e.status === 0;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) { super(message); }
}

export interface Session { token: string; email: string }
const SESSION_KEY = "agrofuel-session";
export const loadSession = (): Session | null => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null"); } catch { return null; } };
export const saveSession = (s: Session | null) => { try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch { /* sem armazenamento */ } };

export class Api {
  /** `token` pode ser uma função: no login do Supabase o token é renovado a cada hora. */
  constructor(public token: string | (() => Promise<string>), public companyId?: string, private onUnauthorized?: () => void) {}

  async req<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    let res: Response;
    // Rede de campo costuma travar em vez de falhar: sem resposta em 15 s, conta como sem conexão.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15_000);
    const token = typeof this.token === "string" ? this.token : await this.token();
    try {
      res = await fetch(`${API_URL}${path}`, {
        signal: abort.signal,
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(this.companyId ? { "x-company-id": this.companyId } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, "network", "Sem conexão com o servidor. Confira a internet e tente de novo.");
    } finally { clearTimeout(timer); }
    if (res.status === 401) this.onUnauthorized?.();
    const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
    if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.message ?? `Erro ${res.status}`, data?.fields);
    return data as T;
  }
  get<T>(path: string) { return this.req<T>("GET", path); }
  post<T>(path: string, body?: unknown, headers?: Record<string, string>) { return this.req<T>("POST", path, body ?? {}, headers); }
  patch<T>(path: string, body: unknown) { return this.req<T>("PATCH", path, body); }
  /** Baixa um arquivo da API (ex.: CSV) com o login atual e entrega ao navegador. */
  async download(path: string, filename: string) {
    const token = typeof this.token === "string" ? this.token : await this.token();
    const res = await fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}`, ...(this.companyId ? { "x-company-id": this.companyId } : {}) } })
      .catch(() => { throw new ApiError(0, "network", "Sem conexão com o servidor. Confira a internet e tente de novo."); });
    if (!res.ok) { const d = await res.json().catch(() => null); throw new ApiError(res.status, d?.code ?? "error", d?.message ?? `Erro ${res.status}`); }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** Login de desenvolvimento (só existe quando a API roda com AUTH_DEV_LOGIN=true, nunca em produção). */
export async function devLogin(email: string): Promise<Session> {
  const res = await fetch(`${API_URL}/dev/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
  if (!res) throw new ApiError(0, "network", "Sem conexão com o servidor.");
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.message ?? "Não foi possível entrar");
  return { token: data.accessToken, email };
}

/**
 * Converte erro da API em ValidationError com os nomes de campo do formulário.
 * `rename` traduz nomes da API para os do formulário quando são diferentes.
 */
export function toFormError(e: unknown, rename: Record<string, string> = {}): never {
  if (e instanceof ApiError && (e.fields || e.status === 400 || e.status === 409)) {
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(e.fields ?? {})) {
      const key = k.replace(/^receive\./, "");
      fields[rename[key] ?? key] = v;
    }
    if (!Object.keys(fields).length) fields._ = e.message;
    // mensagem principal do servidor (ex.: saldo insuficiente) vai no primeiro campo que ela explica
    if (e.code === "insufficient_balance" && fields.liters) fields.liters = e.message;
    throw new ValidationError(fields);
  }
  throw e;
}
