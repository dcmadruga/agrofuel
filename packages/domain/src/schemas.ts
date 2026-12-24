// Esquemas de entrada da API v1, compartilhados com o frontend.
import { z } from "zod";

// Mensagens de validação em português.
z.config(z.locales.pt());
import { ROLES } from "./roles.js";

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const insufficientBalancePolicy = z.enum(["bloquear", "liberar_com_justificativa"]);
export type InsufficientBalancePolicy = z.infer<typeof insufficientBalancePolicy>;

export const createCompanySchema = z.object({
  name: trimmed(2, 120),
  document: z.string().trim().regex(/^\d{11}$|^\d{14}$/, "CPF (11) ou CNPJ (14 dígitos), só números").optional(),
});

export const createFarmSchema = z.object({
  name: trimmed(2, 120),
  tag: trimmed(1, 8).transform((s) => s.toUpperCase()),
  code: trimmed(1, 12).transform((s) => s.toUpperCase()),
  city: trimmed(2, 80).optional(),
  state: z.string().trim().length(2).transform((s) => s.toUpperCase()).optional(),
});

export const updateFarmSchema = createFarmSchema.partial().extend({
  active: z.boolean().optional(),
  insufficientBalancePolicy: insufficientBalancePolicy.optional(),
  reason: trimmed(3, 300).optional(),
}).refine((v) => Object.keys(v).some((k) => k !== "reason"), "Nada para alterar");

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: trimmed(2, 120),
  role: z.enum(ROLES),
  /** Vazio ou ausente = acesso a todas as fazendas da empresa. */
  farmIds: z.array(z.string().uuid()).optional(),
});

export const updateMemberSchema = z.object({
  role: z.enum(ROLES).optional(),
  farmIds: z.array(z.string().uuid()).nullable().optional(),
  active: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, "Nada para alterar");

export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
export type CreateFarmInput = z.infer<typeof createFarmSchema>;
export type UpdateFarmInput = z.infer<typeof updateFarmSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
