import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const frontend = __dirname;
const trial = path.resolve(frontend, "../deploy/communications/trial");
export default defineConfig({
  root: frontend,
  plugins: [react()],
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(frontend, "src") },
      { find: "./globals.css", replacement: path.resolve(frontend, "src/app/globals.css") },
    ],
    dedupe: ["react", "react-dom", "@testing-library/react", "vitest"],
  },
  server: { fs: { allow: [frontend, trial] } },
  test: {
    include: ["../deploy/communications/trial/tests/*.test.tsx"],
    setupFiles: ["./tests/setup-vitest.ts"],
    environment: "jsdom",
    globals: true,
    coverage: {
      provider: "v8",
      allowExternal: true,
      reportsDirectory: "coverage/trial",
      include: [path.join(trial, "ui/**/*.{ts,tsx}")],
      reporter: ["text", "json-summary"],
      thresholds: { perFile: true, lines: 100, statements: 100, functions: 100, branches: 100 },
    },
  },
});
