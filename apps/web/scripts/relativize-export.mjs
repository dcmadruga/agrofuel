// Torna a exportação estática independente do caminho onde é servida
// (troca "/_next/" absoluto por "./_next/"). Usado só para publicar o protótipo.
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "out";
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|js|css|txt)$/.test(name)) {
      const src = readFileSync(p, "utf8");
      const out = src.replaceAll('"/_next/', '"./_next/').replaceAll("'/_next/", "'./_next/").replaceAll("\"/icon.svg", "\"./icon.svg");
      if (out !== src) writeFileSync(p, out);
    }
  }
}
walk(root);
console.log("export relativizado:", root);
