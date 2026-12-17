// Runs the signed-in and access tests against a local Supabase. Starts one if needed, and then
// removes it afterwards. An already running local stack is left alone.
import { spawnSync } from "node:child_process";

const run = (args, options = {}) =>
  spawnSync("npx", args, { shell: process.platform === "win32", encoding: "utf8", ...options });
const status = () => run(["supabase", "status", "-o", "env"]);
const unused =
  "studio,imgproxy,realtime,storage-api,logflare,vector,supavisor,postgres-meta";

const alreadyRunning = status().status === 0;
let exitCode = 1;
try {
  if (!alreadyRunning) {
    console.log("Starting a local Supabase...");
    // Output is hidden on success because it includes the local keys.
    const started = run(["supabase", "start", "-x", unused]);
    if (started.status !== 0) throw new Error(`Supabase did not start.\n${started.stderr}`);
  }
  const values = Object.fromEntries(
    [...status().stdout.matchAll(/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY|MAILPIT_URL)="?([^"\r\n]*)"?/gm)].map((m) => [m[1], m[2]]),
  );
  if (!values.API_URL || !values.ANON_KEY) throw new Error("Could not read the local Supabase URL.");
  exitCode =
    run(["playwright", "test", ...process.argv.slice(2)], {
      stdio: "inherit",
      env: {
        ...process.env,
        E2E_SUPABASE_URL: values.API_URL,
        E2E_SUPABASE_ANON_KEY: values.ANON_KEY,
        E2E_SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
        E2E_MAILPIT_URL: values.MAILPIT_URL ?? "http://127.0.0.1:28324",
      },
    }).status ?? 1;
} catch (error) {
  console.error(error.message);
} finally {
  if (!alreadyRunning) run(["supabase", "stop", "--no-backup"]);
}
process.exit(exitCode);
