// Fábrica de rotas de cadastro (listar, ver, criar, alterar/inativar) com escopo de empresa ou fazenda.
// Cadastros não são apagados: inativar preserva o histórico que aponta para eles.
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import type { ZodType } from "zod";
import type { Tx } from "@agrofuel/db";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { conflict, invalid, notFound } from "../common/http.js";

type Row = Record<string, unknown> & { id: string; farmId?: string | null };
// Delegados do Prisma têm tipos distintos por modelo; aqui o acesso é genérico de propósito.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Delegate = any;

export interface Ref { field: string; model: string; label: string; sameFarm?: boolean }

export interface ResourceConfig {
  path: string;
  entity: string;
  label: string;
  model: string;
  scope: "company" | "farm" | "optionalFarm";
  createSchema: ZodType<Record<string, unknown>>;
  updateSchema: ZodType<Record<string, unknown>>;
  refs?: Ref[];
  uniqueField?: string;
  orderBy: Record<string, "asc" | "desc">;
  /** Regras extras antes de gravar (ex.: capacidade não pode ficar abaixo do saldo). */
  check?: (tx: Tx, data: Record<string, unknown>, before: Row | null) => Promise<void>;
  /** Acrescenta campos calculados (saldo, última leitura). */
  decorate?: (tx: Tx, rows: Row[]) => Promise<Row[]>;
}

const isUnique = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string }; message?: string };
  return x?.code === "P2002" || x?.cause?.code === "23505" || /Unique constraint/i.test(x?.message ?? "");
};

export function resourceController(cfg: ResourceConfig) {
  const delegate = (tx: Tx): Delegate => (tx as unknown as Record<string, Delegate>)[cfg.model];

  @Controller(cfg.path)
  class ResourceController {
    constructor(@Inject(PrismaService) readonly prisma: PrismaService, @Inject(AuditService) readonly audit: AuditService) {}

    where(t: Tenant, farmId?: string) {
      if (cfg.scope === "company") return {};
      if (farmId && !canSeeFarm(t, farmId)) throw notFound("Fazenda");
      const farms = farmId ? [farmId] : t.farmIds;
      if (!farms) return {};
      return cfg.scope === "farm" ? { farmId: { in: farms } } : { OR: [{ farmId: null }, { farmId: { in: farms } }] };
    }

    async refs(tx: Tx, t: Tenant, data: Record<string, unknown>, farmId: string | null | undefined) {
      if (cfg.scope !== "company" && farmId) {
        const farm = canSeeFarm(t, farmId) ? await tx.farm.findUnique({ where: { id: farmId } }) : null;
        if (!farm) throw invalid({ farmId: "Fazenda não encontrada" });
        if (!farm.active) throw invalid({ farmId: "Fazenda inativa" });
      }
      for (const r of cfg.refs ?? []) {
        const id = data[r.field];
        if (typeof id !== "string") continue;
        const row = await (tx as unknown as Record<string, Delegate>)[r.model].findUnique({ where: { id } });
        if (!row) throw invalid({ [r.field]: `${r.label} não encontrado(a)` });
        if (row.active === false) throw invalid({ [r.field]: `${r.label} está inativo(a)` });
        if (r.sameFarm && row.farmId !== farmId) throw invalid({ [r.field]: `${r.label} é de outra fazenda` });
      }
    }

    async load(tx: Tx, t: Tenant, id: string): Promise<Row> {
      const row: Row | null = await delegate(tx).findFirst({ where: { id, ...this.where(t) } });
      if (!row) throw notFound(cfg.label);
      return row;
    }

    async write<T>(fn: () => Promise<T>) {
      try {
        return await fn();
      } catch (e) {
        if (isUnique(e)) throw conflict("duplicate", `Já existe ${cfg.label.toLowerCase()} com este ${cfg.uniqueField === "code" ? "código" : "nome"}`, cfg.uniqueField ? { [cfg.uniqueField]: "Já está em uso" } : undefined);
        throw e;
      }
    }

    @Get()
    @Requires("farm.read")
    list(@CurrentTenant() t: Tenant, @Query("farmId") farmId?: string, @Query("active") active?: string) {
      return this.prisma.tenant(t, async (tx) => {
        const rows: Row[] = await delegate(tx).findMany({
          where: { ...this.where(t, farmId || undefined), ...(active === "true" ? { active: true } : active === "false" ? { active: false } : {}) },
          orderBy: cfg.orderBy,
        });
        return cfg.decorate ? cfg.decorate(tx, rows) : rows;
      });
    }

    @Get(":id")
    @Requires("farm.read")
    get(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string) {
      return this.prisma.tenant(t, async (tx) => {
        const row = await this.load(tx, t, id);
        return cfg.decorate ? (await cfg.decorate(tx, [row]))[0] : row;
      });
    }

    @Post()
    @Requires("catalog.manage")
    create(@CurrentTenant() t: Tenant, @Body(new ZodPipe(cfg.createSchema)) body: Record<string, unknown>) {
      return this.write(() => this.prisma.tenant(t, async (tx) => {
        const farmId = body.farmId as string | null | undefined;
        await this.refs(tx, t, body, farmId);
        await cfg.check?.(tx, body, null);
        const row: Row = await delegate(tx).create({ data: { ...body, companyId: t.companyId } });
        await this.audit.record(tx, t, { action: `${cfg.entity}.created`, entity: cfg.entity, entityId: row.id, farmId: row.farmId ?? null, after: row });
        return cfg.decorate ? (await cfg.decorate(tx, [row]))[0] : row;
      }));
    }

    @Patch(":id")
    @Requires("catalog.manage")
    update(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(cfg.updateSchema)) body: Record<string, unknown>) {
      return this.write(() => this.prisma.tenant(t, async (tx) => {
        const before = await this.load(tx, t, id);
        const farmId = "farmId" in body ? (body.farmId as string | null) : before.farmId;
        await this.refs(tx, t, body, farmId);
        await cfg.check?.(tx, body, before);
        const after: Row = await delegate(tx).update({ where: { id }, data: body });
        const changed = Object.fromEntries(Object.keys(body).map((k) => [k, before[k]]));
        const action = Object.keys(body).length === 1 && "active" in body ? (body.active ? "reactivated" : "deactivated") : "updated";
        await this.audit.record(tx, t, { action: `${cfg.entity}.${action}`, entity: cfg.entity, entityId: id, farmId: after.farmId ?? null, before: changed, after: body });
        return cfg.decorate ? (await cfg.decorate(tx, [after]))[0] : after;
      }));
    }
  }
  Object.defineProperty(ResourceController, "name", { value: `${cfg.model[0].toUpperCase()}${cfg.model.slice(1)}Controller` });
  return ResourceController;
}
