"use client";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { IcX } from "./icons";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";
export function Button({ variant = "secondary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "md" | "lg" | "sm" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none",
        size === "lg" && "min-h-14 px-6 text-lg",
        size === "md" && "min-h-11 px-4 text-[15px]",
        size === "sm" && "min-h-9 px-3 text-sm",
        variant === "primary" && "bg-diesel text-diesel-ink hover:bg-diesel-2 shadow-[inset_0_-2px_0_rgba(0,0,0,.15)]",
        variant === "dark" && "bg-cab text-cab-ink hover:bg-cab-2",
        variant === "secondary" && "bg-card text-ink border border-line hover:border-muted",
        variant === "ghost" && "text-ink hover:bg-black/5",
        variant === "danger" && "bg-bad text-white hover:brightness-110",
        className,
      )}
    />
  );
}

export function Card({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx("bg-card border border-line rounded-2xl", className)}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-[28px] md:text-[34px] leading-[1.05] font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap",
      tone === "ok" && "bg-ok-bg text-ok", tone === "warn" && "bg-warn-bg text-warn", tone === "bad" && "bg-bad-bg text-bad",
      tone === "info" && "bg-info-bg text-info", tone === "neutral" && "bg-black/5 text-muted", className)}>{children}</span>
  );
}

export function Field({ label, error, hint, children, htmlFor, required }: { label: string; error?: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[15px] font-semibold">{label}{required && <span className="text-bad"> *</span>}</label>
      {children}
      {error ? <p role="alert" className="text-sm font-medium text-bad">{error}</p> : hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}

const inputCls = (err?: string) => cx("w-full min-h-12 rounded-xl border bg-white px-3.5 text-ink placeholder:text-muted/70", err ? "border-bad ring-2 ring-bad/15" : "border-line hover:border-muted");
export function Input({ error, ...p }: InputHTMLAttributes<HTMLInputElement> & { error?: string }) {
  return <input {...p} aria-invalid={!!error} className={cx(inputCls(error), p.className)} />;
}
export function Select({ error, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { error?: string }) {
  return <select {...p} aria-invalid={!!error} className={cx(inputCls(error), "pr-8", p.className)}>{children}</select>;
}
export function Textarea({ error, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }) {
  return <textarea {...p} aria-invalid={!!error} className={cx(inputCls(error), "py-3 min-h-20", p.className)} />;
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-white p-1 gap-1">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx("min-h-9 rounded-lg px-3 text-sm font-semibold", value === o.value ? "bg-cab text-cab-ink" : "text-muted hover:text-ink")}>{o.label}</button>
      ))}
    </div>
  );
}

/** Diálogo: folha inferior no celular, modal centralizado no computador. */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const tid = useId();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal aria-labelledby={tid} className={cx("sheet-in bg-card w-full rounded-t-3xl md:rounded-3xl max-h-[92vh] flex flex-col", wide ? "md:max-w-2xl" : "md:max-w-lg")}>
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <h2 id={tid} className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="size-11 grid place-items-center rounded-full hover:bg-black/5"><IcX /></button>
        </div>
        <div className="px-5 pb-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-line flex flex-wrap gap-2 justify-end pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, text, action, icon }: { title: string; text: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-10 px-4">
      {icon && <div className="size-14 rounded-2xl bg-paper grid place-items-center text-muted mb-1">{icon}</div>}
      <p className="font-bold text-lg">{title}</p>
      <p className="text-muted max-w-sm">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Kpi({ label, value, unit, sub, tone }: { label: string; value: string; unit?: string; sub?: ReactNode; tone?: Tone }) {
  return (
    <Card className="p-4 md:p-5">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className={cx("tnum mt-1 text-[30px] md:text-[34px] font-extrabold leading-none", tone === "bad" && "text-bad", tone === "warn" && "text-warn")}>
        {value}{unit && <span className="text-lg font-bold text-muted ml-1">{unit}</span>}
      </p>
      {sub && <p className="text-sm text-muted mt-2">{sub}</p>}
    </Card>
  );
}

/** Barra de nível de tanque. */
export function Level({ value, capacity, min }: { value: number; capacity: number; min: number }) {
  const pct = Math.max(0, Math.min(100, (value / capacity) * 100));
  const low = value < min;
  return (
    <div className="relative h-4 rounded-full bg-paper border border-line overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={capacity} aria-valuenow={value} aria-label="Nível do tanque">
      <div className={cx("h-full rounded-full", low ? "bg-bad" : "bg-diesel")} style={{ width: `${pct}%` }} />
      <div className="absolute top-0 bottom-0 w-0.5 bg-ink/50" style={{ left: `${(min / capacity) * 100}%` }} title="Nível mínimo" />
    </div>
  );
}
