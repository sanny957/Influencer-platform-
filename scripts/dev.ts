import { spawn, type ChildProcess } from "node:child_process";

const npmExec = process.env.npm_execpath;

const run = (args: string[]): ChildProcess =>
  npmExec
    ? spawn(process.execPath, [npmExec, ...args], { stdio: "inherit" })
    : spawn("npm", args, {
        stdio: "inherit",
        shell: process.platform === "win32",
      });

const backend = run(["--prefix", "backend", "start"]);
const frontend = run(["--prefix", "frontend", "run", "dev"]);

const shutdown = (): void => {
  backend.kill();
  frontend.kill();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
