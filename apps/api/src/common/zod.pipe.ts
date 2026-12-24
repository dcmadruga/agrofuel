import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private schema: ZodType<T>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (r.success) return r.data;
    throw new BadRequestException({
      code: "validation_error",
      message: "Dados inválidos",
      fields: Object.fromEntries(r.error.issues.map((i) => [i.path.join(".") || "_", i.message])),
    });
  }
}
