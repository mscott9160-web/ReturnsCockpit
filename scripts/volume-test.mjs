// Measures many signed-in users at once against a local Supabase. Run it with
// `npm run test:volume`. Results describe this computer, not the hosted project.
import { createHmac, randomUUID } from "node:crypto";

const { E2E_SUPABASE_URL: url, E2E_SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
const { E2E_SUPABASE_ANON_KEY: anon, E2E_SUPABASE_JWT_SECRET: secret } = process.env;
if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("The volume test runs only against a local Supabase.");

const users = 50;
const rowsPerUser = 1_000;

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
// Signing tokens here avoids the sign-in rate limit, which is not what this measures.
function tokenFor(id) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: id, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 };
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
async function call(token, method, path, body) {
  const response = await fetch(url + path, {
    method,
    headers: {
      apikey: token === service ? service : anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: method === "GET" ? "count=exact" : "return=representation",
    },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${method} ${path.split("?")[0]}: HTTP ${response.status}`);
  return data;
}
async function measure(name, jobs) {
  const times = [];
  let failed = 0;
  const started = performance.now();
  const results = await Promise.all(
    jobs.map(async (job) => {
      const from = performance.now();
      try {
        return await job();
      } catch (error) {
        if (failed++ === 0) console.error(error.message);
        return null;
      } finally {
        times.push(performance.now() - from);
      }
    }),
  );
  times.sort((left, right) => left - right);
  const at = (share) => Math.round(times[Math.ceil(times.length * share) - 1]);
  console.log(
    `${name}: ${jobs.length} at once, ${failed} failed, half within ${at(0.5)} ms, ` +
      `95% within ${at(0.95)} ms, all done in ${Math.round(performance.now() - started)} ms`,
  );
  if (failed > 0) process.exitCode = 1;
  return results;
}

const people = [];
for (let index = 0; index < users; index++) {
  const email = `volume-${randomUUID()}@example.com`;
  const { id } = await call(service, "POST", "/auth/v1/admin/users", {
    email,
    password: randomUUID(),
    email_confirm: true,
  });
  const token = tokenFor(id);
  const [workspace] = await call(token, "POST", "/rest/v1/workspaces", {
    name: "Volume",
    owner_id: id,
  });
  const member = { workspace_id: workspace.id, user_id: id, role: "owner" };
  await call(token, "POST", "/rest/v1/workspace_members", member);
  people.push({ id, token, workspace: workspace.id });
}

const row = (person, index) => ({
  workspace_id: person.workspace,
  user_id: person.id,
  type: "buy",
  symbol: "MSFT",
  transaction_date: new Date(Date.UTC(2015, 0, 1 + index)).toISOString().slice(0, 10),
  shares: 1,
  price: 100,
  amount: 100,
});
await measure(
  `Import ${rowsPerUser} transactions`,
  people.map((person) => () =>
    call(
      person.token,
      "POST",
      "/rest/v1/transactions",
      Array.from({ length: rowsPerUser }, (_, index) => row(person, index)),
    ),
  ),
);
const ledgers = await measure(
  `Load ${rowsPerUser} transactions`,
  people.map((person) => () =>
    call(
      person.token,
      "GET",
      `/rest/v1/transactions?workspace_id=eq.${person.workspace}&order=ledger_order`,
    ),
  ),
);
if (!ledgers.every((ledger, index) =>
  ledger?.length === rowsPerUser && ledger.every((item) => item.user_id === people[index].id),
)) {
  console.error("A user received a wrong or incomplete ledger.");
  process.exitCode = 1;
}
await measure(
  "Add one transaction",
  people.map((person) => () =>
    call(person.token, "POST", "/rest/v1/transactions", row(person, rowsPerUser)),
  ),
);
const shares = await measure(
  "Ask for 10 quotes",
  people.map((person) => () =>
    call(service, "POST", "/rest/v1/rpc/take_quote_allowance", { for_user: person.id, wanted: 10 }),
  ),
);
const granted = shares.reduce((sum, value) => sum + value, 0);
console.log(`Quote limit: ${granted} of ${users * 10} tickers allowed`);
if (granted !== 55) process.exitCode = 1;
