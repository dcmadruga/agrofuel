// Esquemas de entrada da operação (Fase 4): cadastros, compras, estoque e abastecimentos.
import { z } from "zod";
import "./schemas.js"; // garante as mensagens em português

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optText = (max: number) => z.string().trim().max(max).optional().transform((s) => (s ? s : undefined));
const uuid = z.string().uuid();
const decimals = (n: number) => (v: number) => Math.abs(v * 10 ** n - Math.round(v * 10 ** n)) < 1e-6;
/** Litros: positivo, até 2 casas. */
const liters = z.number().positive().max(10_000_000).refine(decimals(2), "Use no máximo 2 casas decimais");
const meter = z.number().min(0).max(10_000_000).refine(decimals(1), "Use no máximo 1 casa decimal");
/** Data/hora da operação. Não pode estar no futuro (tolerância de 5 minutos para relógios). */
const occurredAt = z.iso.datetime({ offset: true })
  .transform((s) => new Date(s))
  .refine((d) => d.getTime() <= Date.now() + 5 * 60_000, "A data não pode estar no futuro")
  .optional();
const reason = text(10, 500);

export const METER_TYPES = ["horimetro", "hodometro", "nenhum"] as const;
export const MACHINE_TYPES = ["trator", "colheitadeira", "pulverizador", "caminhao", "utilitario", "outro"] as const;
export const MEASUREMENT_MODES = ["manual", "semiautomatica", "automatica"] as const;
export const INVENTORY_METHODS = ["regua", "sensor", "visual"] as const;
export const MOVEMENT_TYPES = [
  "entrada_recebimento", "saida_abastecimento", "transferencia_saida", "transferencia_entrada",
  "ajuste_positivo", "ajuste_negativo", "estorno",
] as const;
export type MeterType = (typeof METER_TYPES)[number];
export type MovementType = (typeof MOVEMENT_TYPES)[number];

const atLeastOne = <T extends z.ZodObject>(s: T) => s.refine((v) => Object.keys(v).length > 0, "Nada para alterar");

// ── Cadastros ──
export const createProductSchema = z.object({ name: text(2, 60), unit: z.literal("L").default("L") });
export const updateProductSchema = atLeastOne(z.object({ name: text(2, 60).optional(), active: z.boolean().optional() }));

export const createActivitySchema = z.object({ name: text(2, 80) });
export const updateActivitySchema = atLeastOne(z.object({ name: text(2, 80).optional(), active: z.boolean().optional() }));

export const createSupplierSchema = z.object({
  name: text(2, 120),
  document: z.string().trim().regex(/^\d{11}$|^\d{14}$/, "CPF (11) ou CNPJ (14 dígitos), só números").optional(),
});
export const updateSupplierSchema = atLeastOne(createSupplierSchema.partial().extend({ active: z.boolean().optional() }));

export const createOperatorSchema = z.object({
  name: text(2, 120),
  document: optText(20),
  /** Ausente ou nulo = atua em todas as fazendas. */
  farmId: uuid.nullable().optional(),
});
export const updateOperatorSchema = atLeastOne(createOperatorSchema.partial().extend({ active: z.boolean().optional() }));

export const createTankSchema = z.object({
  farmId: uuid,
  productId: uuid,
  name: text(2, 60),
  location: optText(120),
  capacity: liters,
  minLevel: z.number().min(0).refine(decimals(2), "Use no máximo 2 casas decimais").default(0),
}).refine((v) => v.minLevel <= v.capacity, { path: ["minLevel"], message: "O nível mínimo não pode passar da capacidade" });
export const updateTankSchema = atLeastOne(z.object({
  name: text(2, 60).optional(),
  location: optText(120),
  capacity: liters.optional(),
  minLevel: z.number().min(0).optional(),
  active: z.boolean().optional(),
}));

export const createPumpSchema = z.object({
  farmId: uuid, tankId: uuid, name: text(2, 60),
  measurement: z.enum(MEASUREMENT_MODES).default("manual"),
});
export const updatePumpSchema = atLeastOne(z.object({
  name: text(2, 60).optional(), measurement: z.enum(MEASUREMENT_MODES).optional(), active: z.boolean().optional(),
}));

const year = z.number().int().min(1960).max(new Date().getFullYear() + 1);
export const createMachineSchema = z.object({
  farmId: uuid,
  code: text(1, 20).transform((s) => s.toUpperCase()),
  name: text(2, 120),
  type: z.enum(MACHINE_TYPES),
  brand: optText(60),
  model: optText(60),
  year: year.optional(),
  productId: uuid,
  meterType: z.enum(METER_TYPES),
  tankCapacity: liters,
  initialMeter: meter.optional(),
  notes: optText(500),
}).refine((v) => v.meterType === "nenhum" || v.initialMeter !== undefined, { path: ["initialMeter"], message: "Informe a leitura atual do medidor" });
export const updateMachineSchema = atLeastOne(z.object({
  farmId: uuid.optional(),
  name: text(2, 120).optional(),
  type: z.enum(MACHINE_TYPES).optional(),
  brand: optText(60), model: optText(60), year: year.optional(),
  tankCapacity: liters.optional(),
  notes: optText(500),
  active: z.boolean().optional(),
}));

// ── Compras e estoque ──
export const receivePurchaseSchema = z.object({
  tankId: uuid,
  receivedLiters: liters,
  receivedAt: occurredAt,
  divergenceReason: optText(500),
});
export const createPurchaseSchema = z.object({
  farmId: uuid, supplierId: uuid, productId: uuid,
  document: text(1, 60),
  purchasedLiters: liters,
  unitPrice: z.number().positive().max(1000).refine(decimals(4), "Use no máximo 4 casas decimais"),
  purchasedAt: occurredAt,
  notes: optText(500),
  /** Compra que já chegou: registra e confirma o recebimento na mesma transação. */
  receive: receivePurchaseSchema.optional(),
});
export const cancelPurchaseSchema = z.object({ reason });

export const createTransferSchema = z.object({
  fromTankId: uuid, toTankId: uuid, liters, reason: optText(500), occurredAt,
}).refine((v) => v.fromTankId !== v.toTankId, { path: ["toTankId"], message: "Origem e destino precisam ser diferentes" });

export const createInventorySchema = z.object({
  tankId: uuid,
  method: z.enum(INVENTORY_METHODS),
  measured: z.number().min(0).refine(decimals(2), "Use no máximo 2 casas decimais"),
  /** Gera movimentação de ajuste com a diferença (exige permissão stock.adjust). */
  adjust: z.boolean().default(false),
  reason: optText(500),
  occurredAt,
}).refine((v) => !v.adjust || (v.reason?.length ?? 0) >= 10, { path: ["reason"], message: "Para gerar ajuste, descreva o motivo (mín. 10 caracteres)" });

// ── Abastecimento ──
export const createRefuelingSchema = z.object({
  machineId: uuid,
  operatorId: uuid,
  pumpId: uuid,
  liters,
  meter: meter.nullable().optional(),
  fullTank: z.boolean().default(false),
  activityId: uuid.optional(),
  notes: optText(500),
  /** Obrigatória se a leitura for menor que a última. */
  meterJustification: optText(500),
  /** Obrigatória se a quantidade passar do saldo e a fazenda liberar com justificativa. */
  balanceJustification: optText(500),
  occurredAt,
  /** Registrado no aparelho sem internet e enviado depois pela fila offline. */
  capturedOffline: z.boolean().default(false),
});
export const reverseRefuelingSchema = z.object({ reason });

export const listQuerySchema = z.object({
  farmId: uuid.optional(),
  machineId: uuid.optional(),
  operatorId: uuid.optional(),
  tankId: uuid.optional(),
  from: z.iso.datetime({ offset: true }).transform((s) => new Date(s)).optional(),
  to: z.iso.datetime({ offset: true }).transform((s) => new Date(s)).optional(),
  format: z.enum(["json", "csv"]).default("json"),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type CreateActivityInput = z.infer<typeof createActivitySchema>;
export type UpdateActivityInput = z.infer<typeof updateActivitySchema>;
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type CreateOperatorInput = z.infer<typeof createOperatorSchema>;
export type UpdateOperatorInput = z.infer<typeof updateOperatorSchema>;
export type CreateTankInput = z.infer<typeof createTankSchema>;
export type UpdateTankInput = z.infer<typeof updateTankSchema>;
export type CreatePumpInput = z.infer<typeof createPumpSchema>;
export type UpdatePumpInput = z.infer<typeof updatePumpSchema>;
export type CreateMachineInput = z.infer<typeof createMachineSchema>;
export type UpdateMachineInput = z.infer<typeof updateMachineSchema>;
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ReceivePurchaseInput = z.infer<typeof receivePurchaseSchema>;
export type CancelPurchaseInput = z.infer<typeof cancelPurchaseSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type CreateInventoryInput = z.infer<typeof createInventorySchema>;
export type CreateRefuelingInput = z.infer<typeof createRefuelingSchema>;
export type ReverseRefuelingInput = z.infer<typeof reverseRefuelingSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;

// ── AgroFuel Connect (Fase 5) ──
export const DEVICE_KINDS = ["medidor", "controlador", "sensor_nivel", "gateway"] as const;
export const createDeviceSchema = z.object({
  farmId: uuid,
  name: text(2, 80),
  kind: z.enum(DEVICE_KINDS),
  manufacturer: optText(60), model: optText(60), serial: optText(60), protocol: optText(60),
  pumpId: uuid.optional(),
  tankId: uuid.optional(),
});
export const updateDeviceSchema = atLeastOne(z.object({
  name: text(2, 80).optional(), manufacturer: optText(60), model: optText(60), serial: optText(60), protocol: optText(60),
  pumpId: uuid.nullable().optional(), tankId: uuid.nullable().optional(), active: z.boolean().optional(),
}));

/**
 * Formato do adaptador genérico de referência ("generico-http-v1").
 * Fabricantes reais terão adaptadores próprios que convertem para o mesmo formato normalizado.
 */
export const genericDeviceEventSchema = z.object({
  eventId: z.string().trim().min(1).max(120),
  type: z.literal("abastecimento"),
  occurredAt: z.iso.datetime({ offset: true }),
  liters: z.number().positive().max(100_000),
  /** Opcional se o dispositivo estiver ligado a uma bomba. */
  pumpId: uuid.optional(),
  /** Código interno da máquina (ex.: lido por TAG/RFID). Sem ele, o evento aguarda complemento. */
  machineCode: z.string().trim().min(1).max(20).optional(),
  operatorId: uuid.optional(),
  meter: z.number().min(0).max(10_000_000).optional(),
  fullTank: z.boolean().optional(),
  /** Totalizador do medidor, guardado para conferência. */
  totalizer: z.number().min(0).optional(),
});

export const completeEventSchema = z.object({
  machineId: uuid,
  operatorId: uuid,
  meter: meter.nullable().optional(),
  fullTank: z.boolean().default(false),
  meterJustification: optText(500),
  balanceJustification: optText(500),
});

export type CreateDeviceInput = z.infer<typeof createDeviceSchema>;
export type UpdateDeviceInput = z.infer<typeof updateDeviceSchema>;
export type GenericDeviceEvent = z.infer<typeof genericDeviceEventSchema>;
export type CompleteEventInput = z.infer<typeof completeEventSchema>;
