import { spawn, type ChildProcess } from "node:child_process";

const npmExec = process.env.npm_execpath;

const run = (args: string[]): ChildProcess =>
  npmExec
    ? spawn(process.execPath, [npmExec, ...args], { stdio: "inherit" })
    : spawn("npm", args, {
        stdio: "inherit",
        shell: process.platform === "win32",
      });

const children = [
  run(["--prefix", "backend", "start"]),
  run(["--prefix", "frontend", "run", "dev"]),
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
