"use client";
import { useState } from "react";
import { ValidationError } from "./commands";
import { ApiError } from "./api";
import { useDemo } from "./store";

/**
 * Envio de formulário: trava o botão enquanto grava, leva erros de campo ao formulário
 * e mostra os demais (rede, permissão) como aviso. Nada é dado como gravado sem resposta.
 */
export function useSubmit(setErrors: (e: Record<string, string>) => void) {
  const { toast } = useDemo();
  const [busy, setBusy] = useState(false);
  const submit = async <T,>(fn: () => Promise<T>, onOk?: (r: T) => void) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      onOk?.(r);
    } catch (err) {
      if (err instanceof ValidationError) {
        setErrors(err.fields);
        if (err.fields._) toast(err.fields._, "erro");
      } else if (err instanceof ApiError) toast(
        err.status === 403 ? "Seu papel não permite esta ação."
          : err.status === 0 ? "Sem internet. Sem conexão, só abastecimentos podem ser registrados (ficam na fila do aparelho). Nada foi gravado."
          : err.message, "erro");
      else { toast("Algo deu errado. Nada foi gravado.", "erro"); console.error(err); }
    } finally { setBusy(false); }
  };
  return { busy, submit };
}
