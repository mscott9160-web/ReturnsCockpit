import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transaction } from "./portfolio.ts";
import {
  addWatchlistSymbol,
  loadWorkspaceTransactions,
  removeWatchlistSymbol,
  replaceWorkspaceTransactions,
} from "./workspaceData.ts";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

// Minimal in-memory stand-in for the Supabase query builder. `failures` lists the write
// operations to reject, in order, such as "delete transactions"; null lets one through.
function fakeClient(tables: Tables, failures: (string | null)[] = []) {
  let nextId = 100;
  const from = (table: string) => {
    let action = "select";
    let values: Row[] = [];
    const filters: ((row: Row) => boolean)[] = [];
    const run = () => {
      if (action !== "select" && failures.length > 0) {
        const failure = failures.shift();
        if (failure) {
          assert.equal(`${action} ${table}`, failure);
          return { data: null, error: new Error("connection lost") };
        }
      }
      const matches = (row: Row) => filters.every((filter) => filter(row));
      if (action === "delete") {
        tables[table] = tables[table].filter((row) => !matches(row));
        return { data: null, error: null };
      }
      if (action === "insert" || action === "upsert") {
        const key = table === "watchlists" ? "name" : "symbol";
        const rows = values.map((value) => {
          const existing =
            action === "upsert" ? tables[table].find((row) => row[key] === value[key]) : undefined;
          if (existing) return existing;
          const row = { id: `${nextId++}`.padStart(32, "0"), created_at: "2026-02-01", ...value };
          tables[table].push(row);
          return row;
        });
        return { data: rows, error: null };
      }
      return { data: tables[table].filter(matches), error: null };
    };
    const builder = {
      select: () => builder,
      insert: (input: Row[]) => ((action = "insert"), (values = input), builder),
      upsert: (input: Row) => ((action = "upsert"), (values = [input]), builder),
      delete: () => ((action = "delete"), builder),
      eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), builder),
      lt: (key: string, value: string) => (
        filters.push((row) => String(row[key]) < value),
        builder
      ),
      single: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return builder;
  };
  return {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    from,
  } as unknown as SupabaseClient;
}

const imported: Transaction[] = [
  {
    id: 1,
    type: "buy",
    symbol: "MSFT",
    date: "2026-01-05",
    shares: 1,
    amount: 400,
    price: 400,
    fees: 0,
  },
];
const ledger = (): Tables => ({
  transactions: [
    { id: "a", symbol: "AAPL", workspace_id: "w1", user_id: "user-1", created_at: "2026-01-01" },
    { id: "b", symbol: "NVDA", workspace_id: "w1", user_id: "user-2", created_at: "2026-01-01" },
  ],
});
const symbols = (tables: Tables) => tables.transactions.map((row) => row.symbol);

test("import replaces only the signed-in user's ledger", async () => {
  const tables = ledger();
  const result = await replaceWorkspaceTransactions("w1", imported, fakeClient(tables));
  assert.equal(result.error, null);
  assert.deepEqual(
    result.data.map((transaction) => transaction.symbol),
    ["MSFT"],
  );
  assert.deepEqual(symbols(tables), ["NVDA", "MSFT"]);
});

test("a failed import insert leaves the existing ledger untouched", async () => {
  const tables = ledger();
  const client = fakeClient(tables, ["insert transactions"]);
  const result = await replaceWorkspaceTransactions("w1", imported, client);
  assert.match(result.error?.message ?? "", /existing ledger is unchanged: connection lost/);
  assert.deepEqual(symbols(tables), ["AAPL", "NVDA"]);
});

test("a failed removal undoes the import", async () => {
  const tables = ledger();
  const client = fakeClient(tables, [null, "delete transactions"]);
  const result = await replaceWorkspaceTransactions("w1", imported, client);
  assert.match(result.error?.message ?? "", /import was undone/);
  assert.deepEqual(symbols(tables), ["AAPL", "NVDA"]);
});

test("a failed undo keeps both ledgers and says so", async () => {
  const tables = ledger();
  const client = fakeClient(tables, [null, "delete transactions", "delete transactions"]);
  const result = await replaceWorkspaceTransactions("w1", imported, client);
  assert.match(result.error?.message ?? "", /combined ledger/);
  assert.deepEqual(symbols(tables), ["AAPL", "NVDA", "MSFT"]);
});

test("a ledger loads in full, or not at all", async () => {
  const stored = Array.from({ length: 5 }, (_, index) => ({
    id: `${index}`.padStart(8, "0"),
    type: "deposit",
    transaction_date: `2026-01-0${5 - index}`,
    amount: index,
    ledger_order: index + 1,
  }));
  // Returns two rows at a time, as Supabase does with 1,000.
  const client = (failAfter = Infinity, hidden = 0) => {
    let after = 0;
    const builder = {
      select: () => builder,
      eq: () => builder,
      gt: (_key: string, value: number) => ((after = value), builder),
      order: async () => {
        const left = stored.filter((row) => row.ledger_order > after);
        return after >= failAfter
          ? { data: null, count: null, error: new Error("connection lost") }
          : { data: left.slice(0, 2), count: left.length + hidden, error: null };
      },
    };
    return { ...fakeClient({}), from: () => builder } as unknown as SupabaseClient;
  };

  const loaded = await loadWorkspaceTransactions("w1", client());
  assert.equal(loaded.error, null);
  assert.deepEqual(
    loaded.data.map((transaction) => transaction.amount),
    [4, 3, 2, 1, 0],
  );
  for (const incomplete of [client(2), client(Infinity, 1)]) {
    const result = await loadWorkspaceTransactions("w1", incomplete);
    assert.ok(result.error);
    assert.deepEqual(result.data, []);
  }
});

test("an invalid import never reaches the database", async () => {
  const tables = ledger();
  const result = await replaceWorkspaceTransactions("w1", [], fakeClient(tables));
  assert.match(result.error?.message ?? "", /non-empty/);
  assert.deepEqual(symbols(tables), ["AAPL", "NVDA"]);
});

test("watchlist changes touch one symbol and survive a failed write", async () => {
  const tables: Tables = {
    watchlists: [{ id: "list-1", workspace_id: "w1", name: "Default" }],
    watchlist_items: [{ watchlist_id: "list-1", symbol: "TSLA" }],
  };
  const watched = () => tables.watchlist_items.map((row) => row.symbol);
  const failing = fakeClient(tables, [null, "upsert watchlist_items"]);
  assert.match((await addWatchlistSymbol("w1", "V", failing)).error?.message ?? "", /lost/);
  assert.deepEqual(watched(), ["TSLA"]);
  assert.equal((await addWatchlistSymbol("w1", "V", fakeClient(tables))).error, null);
  assert.deepEqual(watched(), ["TSLA", "V"]);
  assert.equal((await removeWatchlistSymbol("w1", "TSLA", fakeClient(tables))).error, null);
  assert.deepEqual(watched(), ["V"]);
});
