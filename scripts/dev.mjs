// `pnpm dev`: API, worker, scheduler and web app together. Works on macOS, Linux and Windows.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env");
const fail = (m) => { console.error(`\n${m}\n`); process.exit(1); };

if (!existsSync(envFile)) {
  const example = readFileSync(path.join(root, ".env.example"), "utf8");
  writeFileSync(envFile, example.replace(/^ENCRYPTION_KEY=.*$/m, `ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`));
  console.log("Created .env with a new ENCRYPTION_KEY.");
}

const env = { ...process.env };
for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  const v = m[2].replace(/\s+#.*$/, "").trim();
  if (env[m[1]] === undefined) env[m[1]] = v;
}
if (!env.ENCRYPTION_KEY) fail("ENCRYPTION_KEY is empty in .env. Put the output of `openssl rand -base64 32` there.");
if (!path.isAbsolute(env.STORAGE_DIR || "")) env.STORAGE_DIR = path.resolve(root, env.STORAGE_DIR || ".data/storage");
// No Redis needed locally: an empty URL means in-memory rate limiting.
if (env.REDIS_URL === "redis://localhost:6379" && !(await reachable(6379))) env.REDIS_URL = "";

function reachable(port, host = "127.0.0.1") {
  return new Promise((ok) => {
    const s = net.connect({ port, host }, () => { s.destroy(); ok(true); });
    s.on("error", () => ok(false));
    s.setTimeout(1000, () => { s.destroy(); ok(false); });
  });
}

const db = new URL(env.DATABASE_URL.replace(/^postgres(ql)?:/, "http:"));
const dbPort = Number(db.port || 5432);
if (!(await reachable(dbPort, db.hostname))) {
  const docker = spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
  if (docker && ["localhost", "127.0.0.1"].includes(db.hostname)) {
    console.log("No PostgreSQL found; starting one with Docker (docker-compose.dev.yml)...");
    spawnSync("docker", ["compose", "-f", "docker-compose.dev.yml", "up", "-d", "postgres"], { cwd: root, stdio: "inherit" });
    for (let i = 0; i < 40 && !(await reachable(dbPort, db.hostname)); i++) await new Promise((r) => setTimeout(r, 1000));
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!(await reachable(dbPort, db.hostname))) {
    fail(`Cannot reach PostgreSQL at ${db.hostname}:${dbPort}.\nInstall PostgreSQL 16 (or start Docker), create a database, and set DATABASE_URL in .env.\nThe default is postgres://docwright:docwright@localhost:5432/docwright`);
  }
}

if (spawnSync("go", ["version"], { stdio: "ignore" }).status !== 0) fail("Go 1.26 or newer is required: https://go.dev/dl/");

const procs = [];
const run = (name, cmd, args, cwd) => {
  const p = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" });
  const tag = `[${name}]`.padEnd(12);
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => String(d).split("\n").filter(Boolean).forEach((l) => console.log(tag, l)));
  p.on("exit", (code) => { if (!stopping) { console.log(tag, `exited (${code}); stopping everything`); stop(code ?? 1); } });
  procs.push(p);
};
let stopping = false;
const stop = (code = 0) => { stopping = true; procs.forEach((p) => p.kill()); setTimeout(() => process.exit(code), 500); };
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

const be = path.join(root, "backend");
run("api", "go", ["run", "./cmd/api"], be);
await new Promise((r) => setTimeout(r, 4000)); // let the first process apply migrations
run("worker", "go", ["run", "./cmd/worker"], be);
run("scheduler", "go", ["run", "./cmd/scheduler"], be);
run("web", "pnpm", ["--filter", "@docwright/web", "dev"], root);
console.log("\nWeb: http://localhost:3000   API: http://localhost:8080\nEmails (verification links, signing codes) are printed above by [worker].\nCtrl+C stops everything.\n");
