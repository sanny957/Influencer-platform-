import { spawn } from "node:child_process";

const run = (cmd, args) =>
  spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });

const backend = run("npm", ["--prefix", "backend", "start"]);
const frontend = run("npm", ["--prefix", "frontend", "run", "dev"]);

const shutdown = () => {
  backend.kill();
  frontend.kill();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
