import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_API_URL ? "AgroFuel" : "AgroFuel · Protótipo",
  manifest: "manifest.webmanifest",
  description: "Protótipo navegável do AgroFuel: gestão de combustível e abastecimento agrícola. Dados de demonstração fictícios.",
  other: { "claude:search": "Protótipo navegável do AgroFuel, um sistema de gestão de combustível para fazendas. Mostra painel com saldo de tanques e alertas, registro de abastecimento por máquina, livro de movimentações de estoque, cadastro de máquinas, indicadores de consumo em litros por hora e cadastro de dispositivos de automação. Interface verde-escura e âmbar, para celular e computador, com dados fictícios." },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#143423" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
