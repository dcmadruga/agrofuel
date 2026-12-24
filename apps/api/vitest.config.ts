import { defineConfig } from "vitest/config";
import swc from "unplugin-swc";

// SWC mantém os metadados de decorators que a injeção de dependência do Nest usa.
export default defineConfig({
  plugins: [swc.vite({ module: { type: "es6" } })],
  test: { environment: "node", fileParallelism: false, testTimeout: 20000, hookTimeout: 60000 },
});
