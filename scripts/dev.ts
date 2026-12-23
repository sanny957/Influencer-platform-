import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");

const spawnNode = (script: string, cwd: string): ChildProcess =>
  spawn(process.execPath, [script], { cwd, stdio: "inherit" });

const viteBin = (dir: string): string =>
  path.join(rootDir, dir, "node_modules", "vite", "bin", "vite.js");

const children = [
  spawnNode(
    path.join(rootDir, "backend", "src", "index.ts"),
    path.join(rootDir, "backend"),
  ),
  spawnNode(viteBin("frontend"), path.join(rootDir, "frontend")),
  spawnNode(viteBin("admin-frontend"), path.join(rootDir, "admin-frontend")),
];

let shuttingDown = false;

const shutdown = (exitCode = 0): void => {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(exitCode);
};

for (const child of children) {
  child.on("exit", (code) => {
    if (!shuttingDown) shutdown(code ?? 1);
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
