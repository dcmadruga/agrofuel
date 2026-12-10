import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { createPrisma, withTenant, type TenantContext, type Tx } from "@agrofuel/db";
import { APP_CONFIG, type AppConfig } from "../config.js";

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly client: ReturnType<typeof createPrisma>;
  constructor(@Inject(APP_CONFIG) cfg: AppConfig) {
    this.client = createPrisma(cfg.databaseUrl);
  }
  /** Toda leitura e escrita de dados de empresa passa por aqui (RLS ativo na transação). */
  tenant<T>(ctx: TenantContext, fn: (tx: Tx) => Promise<T>) {
    return withTenant(this.client, ctx, fn);
  }
  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
