// Tipos de domínio do protótipo. Espelham as entidades do PRD (seção 14)
// e serão movidos para packages/domain na Fase 3.

export type ID = string;

export type MeterType = "horimetro" | "hodometro" | "nenhum";
export type MachineType = "trator" | "colheitadeira" | "pulverizador" | "caminhao" | "utilitario" | "outro";
export type RecordSource = "manual" | "semiautomatico" | "automatico";

export interface Company { id: ID; name: string }
/** `tag` e `code` são as duas linhas do bloco de seleção (ex.: "FAZ" / "STA CLARA"). */
export interface Farm { id: ID; companyId: ID; name: string; city: string; tag?: string; code?: string }
export interface FuelProduct { id: ID; name: string; unit: "L" }
export interface Operator { id: ID; farmIds: ID[]; name: string; role: "operador" | "motorista" | "responsavel" | "gestor" }
export interface Activity { id: ID; name: string }

/** O que fazer quando o abastecimento pede mais do que o saldo calculado do tanque. */
export type InsufficientBalancePolicy = "bloquear" | "liberar_com_justificativa";
export interface FarmSettings { insufficientBalance: InsufficientBalancePolicy }
export const defaultFarmSettings: FarmSettings = { insufficientBalance: "bloquear" };

export interface Tank {
  id: ID; farmId: ID; name: string; productId: ID;
  capacity: number; minLevel: number; location: string;
}

export interface Pump { id: ID; farmId: ID; tankId: ID; name: string; measurement: "manual" | "semiautomatica" | "automatica" }

export interface Machine {
  id: ID; farmId: ID; code: string; name: string; type: MachineType;
  brand: string; model: string; year: number; productId: ID;
  meterType: MeterType; tankCapacity: number; active: boolean; notes?: string;
  initialMeter: number; createdAt: string;
}

export type MovementType =
  | "entrada_recebimento"
  | "saida_abastecimento"
  | "transferencia_saida"
  | "transferencia_entrada"
  | "ajuste_positivo"
  | "ajuste_negativo"
  | "estorno"
  /** Só no modo conectado: resume o histórico mais antigo que não foi carregado. */
  | "saldo_anterior";

/** Livro de movimentações: só recebe inserções. O saldo é a soma de `liters`. */
export interface StockMovement {
  id: ID; farmId: ID; tankId: ID; type: MovementType;
  liters: number; // com sinal: + entra no tanque, - sai
  at: string; byId: ID; reason?: string;
  ref: { kind: "abastecimento" | "recebimento" | "transferencia" | "inventario" | "estorno" | "historico"; id: ID };
  reversesId?: ID; linkedId?: ID;
}

export interface Refueling {
  id: ID; farmId: ID; machineId: ID; operatorId: ID; tankId: ID; pumpId: ID; productId: ID;
  liters: number; meter: number | null; fullTank: boolean; activityId?: ID;
  at: string; source: RecordSource; notes?: string; meterJustification?: string;
  movementId: ID; status: "confirmado" | "estornado";
  /** Preenchido quando o abastecimento foi liberado acima do saldo calculado. */
  balanceOverride?: { balanceBefore: number; justification: string };
  reversal?: { at: string; byId: ID; reason: string; movementId: ID };
}

export interface Receipt {
  id: ID; farmId: ID; tankId: ID; supplier: string; document: string;
  purchasedLiters: number; receivedLiters: number; unitPrice: number;
  divergenceReason?: string; at: string; byId: ID; movementId: ID;
}

export interface Transfer { id: ID; farmId: ID; fromTankId: ID; toTankId: ID; liters: number; at: string; byId: ID; reason?: string }

export interface InventoryCount {
  id: ID; farmId: ID; tankId: ID; at: string; byId: ID;
  method: "regua" | "sensor" | "visual";
  measured: number; calculated: number; adjustmentMovementId?: ID; reason?: string;
}

export interface Device {
  id: ID; farmId: ID; name: string; kind: "medidor" | "controlador" | "sensor_nivel" | "gateway";
  pumpId?: ID; tankId?: ID; manufacturer: string; model: string; serial: string; protocol: string;
  createdAt: string;
}

export interface AuditEntry { id: ID; at: string; byId: ID; action: string; entity: string; entityId: ID; detail?: string }

export interface DemoState {
  version: number;
  company: Company;
  farms: Farm[];
  products: FuelProduct[];
  operators: Operator[];
  activities: Activity[];
  tanks: Tank[];
  pumps: Pump[];
  machines: Machine[];
  movements: StockMovement[];
  refuelings: Refueling[];
  receipts: Receipt[];
  transfers: Transfer[];
  inventories: InventoryCount[];
  devices: Device[];
  audit: AuditEntry[];
  /** Configurações operacionais por propriedade. */
  farmSettings: Record<ID, FarmSettings>;
  /** Usuário fictício "logado" no protótipo. */
  currentUserId: ID;
  /** Modo conectado: fornecedores cadastrados (no protótipo o fornecedor é texto livre). */
  suppliers?: { id: ID; name: string; active: boolean }[];
  /** Modo conectado: nomes dos usuários da empresa, para mostrar quem fez cada registro. */
  userNames?: Record<ID, string>;
}
