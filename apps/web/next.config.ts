import type { NextConfig } from "next";

// Protótipo: exportação estática (SPA com rotas por hash) para poder ser
// publicado como página única. Na Fase 3 isto volta ao modo servidor.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
