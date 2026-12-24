// Ícones em SVG inline (traço 2px), sem dependência externa.
import type { SVGProps } from "react";
const base = (d: React.ReactNode) => function Icon(p: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>{d}</svg>;
};
export const IcPainel = base(<><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>);
export const IcBomba = base(<><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M3 21h12"/><path d="M6 8h6"/><path d="M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/></>);
export const IcTanque = base(<><ellipse cx="12" cy="5" rx="8" ry="2.5"/><path d="M4 5v14c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V5"/><path d="M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/></>);
export const IcTrator = base(<><circle cx="7" cy="17" r="4"/><circle cx="18" cy="18" r="2.5"/><path d="M7 13V7h6l2 6h4v5h-1"/><path d="M11 18h4.5"/><path d="M9 7V4"/></>);
export const IcConsumo = base(<><path d="M3 20h18"/><path d="M6 16V10"/><path d="M11 16V6"/><path d="M16 16v-4"/><path d="M20 16V8"/></>);
export const IcAuto = base(<><rect x="4" y="7" width="16" height="12" rx="2"/><path d="M9 3h6"/><path d="M12 3v4"/><circle cx="9" cy="13" r="1.3"/><circle cx="15" cy="13" r="1.3"/></>);
export const IcMais = base(<><path d="M12 5v14M5 12h14"/></>);
export const IcX = base(<><path d="M6 6l12 12M18 6 6 18"/></>);
export const IcAlerta = base(<><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17.5v.01"/></>);
export const IcOk = base(<><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>);
export const IcBusca = base(<><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>);
export const IcSeta = base(<><path d="m9 6 6 6-6 6"/></>);
export const IcVoltar = base(<><path d="m15 6-6 6 6 6"/></>);
export const IcEngrenagem = base(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></>);
export const IcSetaCurva = base(<><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></>);
export const IcTransfer = base(<><path d="M7 7h13l-3-3"/><path d="M17 17H4l3 3"/></>);
export const IcRegua = base(<><path d="M4 20 20 4"/><path d="m7 17 2 2M10 14l2 2M13 11l2 2M16 8l2 2"/></>);
export const IcEntrada = base(<><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/></>);
export const IcRelatorio = base(<><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/></>);
export const IcUsuarios = base(<><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></>);
