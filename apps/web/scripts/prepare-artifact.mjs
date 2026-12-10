// Prepara a exportação para ser publicada como página (Artifact):
// nomes iniciados por "_" são reservados lá, então _next/ vira assets/.
import { cpSync, rmSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const src = process.argv[2] ?? "out";
const dst = process.argv[3] ?? "out-artifact";
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true, filter: (p) => !/(^|\/)(__next\.|404|_not-found|_buildManifest|_ssgManifest|_clientMiddlewareManifest)/.test(p.slice(src.length)) });
cpSync(join(dst, "_next"), join(dst, "assets"), { recursive: true });
rmSync(join(dst, "_next"), { recursive: true });
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|js|css|txt)$/.test(name)) {
      const s = readFileSync(p, "utf8");
      const o = s.replaceAll("./_next/", "./assets/").replaceAll('"/_next/', '"./assets/');
      if (o !== s) writeFileSync(p, o);
    }
  }
}
walk(dst);
console.log("pronto para publicar:", dst);
