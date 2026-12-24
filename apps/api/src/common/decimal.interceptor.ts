import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import { map } from "rxjs";

/** Prisma devolve colunas numeric como Decimal; a API responde números simples. */
const isDecimal = (v: unknown): v is { toNumber(): number } =>
  !!v && typeof v === "object" && typeof (v as { toNumber?: unknown }).toNumber === "function" && "d" in v && "e" in v;

export function plain(v: unknown): unknown {
  if (isDecimal(v)) return v.toNumber();
  if (v instanceof Date || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(plain);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
}

@Injectable()
export class DecimalInterceptor implements NestInterceptor {
  intercept(_: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((body) => (typeof body === "string" || Buffer.isBuffer(body) ? body : plain(body))));
  }
}
