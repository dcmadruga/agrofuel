import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";

export const notFound = (what: string) => new NotFoundException({ code: "not_found", message: `${what} não encontrado(a)` });
export const forbidden = () => new ForbiddenException({ code: "forbidden", message: "Seu papel não permite esta ação" });
/** Erro de regra de negócio ligado a campos do formulário. */
export const invalid = (fields: Record<string, string>, code = "validation_error") =>
  new BadRequestException({ code, message: Object.values(fields)[0] ?? "Dados inválidos", fields });
export const conflict = (code: string, message: string, fields?: Record<string, string>) => new ConflictException({ code, message, fields });
