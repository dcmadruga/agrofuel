// Papéis predefinidos (PRD 5.3) e o que cada um pode fazer.
// A verificação acontece SEMPRE no backend; o frontend só usa para esconder botões.

export const ROLES = ["admin", "gestor", "responsavel", "operador", "tecnico"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Proprietário / administrador",
  gestor: "Gestor da fazenda",
  responsavel: "Responsável pelo combustível",
  operador: "Operador / motorista",
  tecnico: "Técnico de automação",
};

export const PERMISSIONS = [
  "company.read",
  "company.manage",
  "farm.read",
  "farm.manage",
  "farm.settings",
  "member.read",
  "member.manage",
  "audit.read",
  // Fase 4: operação
  "catalog.manage", // produtos, tanques, bombas, máquinas, operadores, fornecedores, atividades
  "purchase.manage", // compras
  "stock.receive", // confirmar recebimento (gera entrada)
  "stock.transfer",
  "stock.inventory", // registrar medição física
  "stock.adjust", // transformar diferença de inventário em ajuste
  "refueling.create",
  "refueling.reverse",
  "report.read",
  // Fase 5: AgroFuel Connect
  "device.read", // ver dispositivos e eventos
  "device.manage", // cadastrar dispositivo, gerar chave, inativar
  "event.handle", // completar evento semiautomático ou reprocessar evento rejeitado
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const matrix: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  gestor: [
    "company.read", "farm.read", "farm.settings", "member.read", "audit.read",
    "catalog.manage", "purchase.manage", "stock.receive", "stock.transfer", "stock.inventory", "stock.adjust",
    "refueling.create", "refueling.reverse", "report.read", "device.read", "event.handle",
  ],
  responsavel: [
    "company.read", "farm.read", "member.read",
    "purchase.manage", "stock.receive", "stock.transfer", "stock.inventory", "refueling.create", "report.read",
    "device.read", "event.handle",
  ],
  operador: ["company.read", "farm.read", "refueling.create"],
  tecnico: ["company.read", "farm.read", "device.read", "device.manage"],
};

export function can(role: Role, permission: Permission): boolean {
  return matrix[role].includes(permission);
}

export function permissionsOf(role: Role): Permission[] {
  return [...matrix[role]];
}
