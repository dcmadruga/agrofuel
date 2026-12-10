import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import type { Response } from "express";

/** Formato único de erro: { code, message, fields? }. Erros inesperados não vazam detalhes. */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private log = new Logger("API");
  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err instanceof HttpException) {
      const status = err.getStatus();
      const body = err.getResponse();
      const obj = typeof body === "string" ? { message: body } : (body as Record<string, unknown>);
      res.status(status).json({ code: obj.code ?? codeFor(status), message: obj.message ?? err.message, ...(obj.fields ? { fields: obj.fields } : {}) });
      return;
    }
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "P2002") { res.status(409).json({ code: "conflict", message: "Registro duplicado" }); return; }
    this.log.error(err);
    res.status(500).json({ code: "internal_error", message: "Erro interno" });
  }
}

const codeFor = (s: number) => ({ 400: "bad_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found", 409: "conflict" } as Record<number, string>)[s] ?? "error";
