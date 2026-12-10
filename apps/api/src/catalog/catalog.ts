import {
  createActivitySchema, createMachineSchema, createOperatorSchema, createProductSchema, createPumpSchema, createSupplierSchema, createTankSchema,
  updateActivitySchema, updateMachineSchema, updateOperatorSchema, updateProductSchema, updatePumpSchema, updateSupplierSchema, updateTankSchema,
} from "@agrofuel/domain";
import { resourceController } from "./resource.js";
import { balances, lastMeters } from "../operation/queries.js";
import { invalid } from "../common/http.js";
import { fmtL } from "../operation/stock.service.js";

export const ProductsController = resourceController({
  path: "products", entity: "product", label: "Produto", model: "fuelProduct", scope: "company",
  createSchema: createProductSchema, updateSchema: updateProductSchema, uniqueField: "name", orderBy: { name: "asc" },
});

export const ActivitiesController = resourceController({
  path: "activities", entity: "activity", label: "Atividade", model: "activity", scope: "company",
  createSchema: createActivitySchema, updateSchema: updateActivitySchema, uniqueField: "name", orderBy: { name: "asc" },
});

export const SuppliersController = resourceController({
  path: "suppliers", entity: "supplier", label: "Fornecedor", model: "supplier", scope: "company",
  createSchema: createSupplierSchema, updateSchema: updateSupplierSchema, orderBy: { name: "asc" },
});

export const OperatorsController = resourceController({
  path: "operators", entity: "operator", label: "Operador", model: "operator", scope: "optionalFarm",
  createSchema: createOperatorSchema, updateSchema: updateOperatorSchema, orderBy: { name: "asc" },
});

export const TanksController = resourceController({
  path: "tanks", entity: "tank", label: "Tanque", model: "tank", scope: "farm",
  createSchema: createTankSchema, updateSchema: updateTankSchema, uniqueField: "name", orderBy: { name: "asc" },
  refs: [{ field: "productId", model: "fuelProduct", label: "Produto" }],
  async check(tx, data, before) {
    if (!before) return;
    const capacity = (data.capacity as number | undefined) ?? Number(before.capacity);
    const minLevel = (data.minLevel as number | undefined) ?? Number(before.minLevel);
    if (minLevel > capacity) throw invalid({ minLevel: "O nível mínimo não pode passar da capacidade" });
    if (data.capacity !== undefined) {
      const bal = (await balances(tx, [before.id])).get(before.id) ?? 0;
      if (capacity < bal) throw invalid({ capacity: `O saldo atual (${fmtL(bal)}) é maior que a nova capacidade` });
    }
  },
  async decorate(tx, rows) {
    const b = await balances(tx, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, balance: b.get(r.id) ?? 0 }));
  },
});

export const PumpsController = resourceController({
  path: "pumps", entity: "pump", label: "Bomba", model: "pump", scope: "farm",
  createSchema: createPumpSchema, updateSchema: updatePumpSchema, orderBy: { name: "asc" },
  refs: [{ field: "tankId", model: "tank", label: "Tanque", sameFarm: true }],
});

export const MachinesController = resourceController({
  path: "machines", entity: "machine", label: "Máquina", model: "machine", scope: "farm",
  createSchema: createMachineSchema, updateSchema: updateMachineSchema, uniqueField: "code", orderBy: { code: "asc" },
  refs: [{ field: "productId", model: "fuelProduct", label: "Combustível" }],
  async decorate(tx, rows) {
    const m = await lastMeters(tx, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, lastMeter: r.meterType === "nenhum" ? null : m.get(r.id) ?? Number(r.initialMeter) }));
  },
});

export const CATALOG_CONTROLLERS = [ProductsController, ActivitiesController, SuppliersController, OperatorsController, TanksController, PumpsController, MachinesController];
