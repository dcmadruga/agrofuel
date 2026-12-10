import type { Response } from "express";

type Col<T> = [header: string, get: (row: T) => unknown];

/** CSV no formato que o Excel em português abre direto: ponto e vírgula, vírgula decimal, BOM UTF-8. */
export function sendCsv<T>(res: Response, filename: string, rows: T[], cols: Col<T>[]) {
  const cell = (v: unknown) => {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString();
    if (typeof v === "number") return String(v).replace(".", ",");
    const s = String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [cols.map((c) => c[0]).join(";"), ...rows.map((r) => cols.map((c) => cell(c[1](r))).join(";"))].join("\r\n");
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", `attachment; filename="${filename}"`);
  res.send("﻿" + body + "\r\n");
}
