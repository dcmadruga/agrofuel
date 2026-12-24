import { describe, it, expect } from "vitest";
import { can, ROLES, updateFarmSchema, inviteMemberSchema } from "./index.js";

describe("permissões", () => {
  it("só admin gerencia membros e fazendas", () => {
    for (const r of ROLES) {
      expect(can(r, "member.manage")).toBe(r === "admin");
      expect(can(r, "farm.manage")).toBe(r === "admin");
    }
  });
  it("todos leem as fazendas a que têm acesso", () => {
    for (const r of ROLES) expect(can(r, "farm.read")).toBe(true);
  });
  it("gestor altera regras da fazenda, operador não", () => {
    expect(can("gestor", "farm.settings")).toBe(true);
    expect(can("operador", "farm.settings")).toBe(false);
  });
});

describe("esquemas", () => {
  it("atualização de fazenda exige ao menos um campo além do motivo", () => {
    expect(updateFarmSchema.safeParse({ reason: "só motivo" }).success).toBe(false);
    expect(updateFarmSchema.safeParse({ insufficientBalancePolicy: "liberar_com_justificativa" }).success).toBe(true);
  });
  it("convite normaliza e-mail", () => {
    const r = inviteMemberSchema.parse({ email: " Ana@Ex.com ", name: "Ana", role: "operador" });
    expect(r.email).toBe("ana@ex.com");
  });
});
