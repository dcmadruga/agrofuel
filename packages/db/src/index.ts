import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

export * from "./generated/prisma/client.js";
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export function createPrisma(connectionString: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export interface TenantContext {
  userId: string;
  /** Ausente em rotas que não pertencem a uma empresa (ex.: listar minhas empresas). */
  companyId?: string;
}

/**
 * Executa `fn` numa transação com o contexto de tenant definido para o Row Level Security.
 * Todo acesso da API a dados de empresa passa por aqui.
 */
export async function withTenant<T>(prisma: PrismaClient, ctx: TenantContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.user_id', ${ctx.userId}, true), set_config('app.company_id', ${ctx.companyId ?? ""}, true)`;
    return fn(tx);
  });
}
