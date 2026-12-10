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
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const matrix: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  gestor: ["company.read", "farm.read", "farm.settings", "member.read", "audit.read"],
  responsavel: ["company.read", "farm.read", "member.read"],
  operador: ["company.read", "farm.read"],
  tecnico: ["company.read", "farm.read"],
};

export function can(role: Role, permission: Permission): boolean {
  return matrix[role].includes(permission);
}

export function permissionsOf(role: Role): Permission[] {
  return [...matrix[role]];
}
