import type { SupabaseClient, User } from "@supabase/supabase-js";
import { parseTransactions, sortByDate } from "./portfolio.ts";
import type { Transaction } from "./portfolio.ts";
import { isSupabaseConfigured, supabase } from "./supabase.ts";

type WorkspaceRow = { id: string; name: string; owner_id: string };
type TransactionRow = {
  id: string;
  type: Transaction["type"];
  symbol: string | null;
  transaction_date: string;
  shares: number | string | null;
  amount: number | string | null;
  price: number | string | null;
  fees: number | string | null;
};
type WatchlistRow = { id: string; name: string };
type WatchlistItemRow = { symbol: string };

export type WorkspaceResult<T> = { data: T; error: Error | null };
export type Workspace = { id: string; name: string; ownerId: string };

const errorResult = <T>(data: T, message: string): WorkspaceResult<T> => ({
  data,
  error: new Error(message),
});
const configuredClient = () => (isSupabaseConfigured && supabase ? supabase : null);
const toNumber = (value: number | string | null): number =>
  typeof value === "number" ? value : Number(value ?? 0);

// The app uses number ids. The first 12 hex digits of a UUID fit exactly in one, and are random
// enough that two transactions in a ledger do not share an id.
export function transactionRowToTransaction(row: TransactionRow): Transaction {
  return {
    id: Number.parseInt(row.id.replace(/-/g, "").slice(0, 12), 16),
    type: row.type,
    symbol: row.symbol ?? "",
    date: row.transaction_date,
    shares: toNumber(row.shares),
    amount: toNumber(row.amount),
    price: toNumber(row.price),
    fees: toNumber(row.fees),
  };
}

export function transactionToRow(transaction: Transaction, workspaceId: string, userId: string) {
  return {
    workspace_id: workspaceId,
    user_id: userId,
    type: transaction.type,
    symbol: transaction.symbol || null,
    transaction_date: transaction.date,
    shares: transaction.shares,
    amount: transaction.amount,
    price: transaction.price,
    fees: transaction.fees,
  };
}

async function currentUser(client = configuredClient()): Promise<WorkspaceResult<User>> {
  if (!client)
    return errorResult(
      null as never,
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
    );
  const { data, error } = await client.auth.getUser();
  if (error) return { data: null as never, error };
  return data.user
    ? { data: data.user, error: null }
    : errorResult(null as never, "You must be authenticated to access workspace data.");
}

export async function findOrCreatePersonalWorkspace(): Promise<WorkspaceResult<Workspace | null>> {
  const user = await currentUser();
  if (user.error) return { data: null, error: user.error };
  const client = configuredClient()!;
  const existing = await client
    .from("workspaces")
    .select("id,name,owner_id")
    .eq("owner_id", user.data.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existing.error) return { data: null, error: existing.error };
  let workspace = existing.data as WorkspaceRow | null;
  if (!workspace) {
    const created = await client
      .from("workspaces")
      .insert({ name: "Personal workspace", owner_id: user.data.id })
      .select("id,name,owner_id")
      .single();
    if (created.error) return { data: null, error: created.error };
    workspace = created.data as WorkspaceRow;
    const member = await client
      .from("workspace_members")
      .insert({ workspace_id: workspace.id, user_id: user.data.id, role: "owner" });
    if (member.error)
      return {
        data: null,
        error: new Error(`Workspace created but membership setup failed: ${member.error.message}`),
      };
  }
  return {
    data: { id: workspace.id, name: workspace.name, ownerId: workspace.owner_id },
    error: null,
  };
}

export async function loadWorkspaceTransactions(
  workspaceId: string,
  client: SupabaseClient | null = configuredClient(),
): Promise<WorkspaceResult<Transaction[]>> {
  const user = await currentUser(client);
  if (user.error) return { data: [], error: user.error };
  const rows: (TransactionRow & { ledger_order: number })[] = [];
  // Supabase returns at most 1,000 rows for one request. A missing row would make every total wrong,
  // so this reads until none are left and returns nothing if any request fails.
  for (;;) {
    const page = await client!
      .from("transactions")
      .select("id,type,symbol,transaction_date,shares,amount,price,fees,ledger_order", {
        count: "exact",
      })
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.data.id)
      .gt("ledger_order", rows.at(-1)?.ledger_order ?? 0)
      .order("ledger_order", { ascending: true });
    if (page.error) return { data: [], error: page.error };
    rows.push(...(page.data as typeof rows));
    if (page.count === null) return errorResult([], "Could not confirm that every row loaded.");
    if (page.data.length >= page.count) break;
    if (page.data.length === 0) return errorResult([], "Some transactions could not be loaded.");
  }
  return { data: sortByDate(rows.map(transactionRowToTransaction)), error: null };
}

// Inserts the new ledger before removing the old one, so no failure can lose transactions.
// Rows from one insert share a created_at, which separates the new ledger from the old.
export async function replaceWorkspaceTransactions(
  workspaceId: string,
  transactions: Transaction[],
  client: SupabaseClient | null = configuredClient(),
): Promise<WorkspaceResult<Transaction[]>> {
  const user = await currentUser(client);
  if (user.error) return { data: [], error: user.error };
  try {
    parseTransactions(JSON.stringify({ transactions }), true);
  } catch (error) {
    return errorResult(
      [],
      error instanceof Error ? error.message : "Transactions failed validation.",
    );
  }
  const inserted = await client!
    .from("transactions")
    .insert(
      transactions.map((transaction) => transactionToRow(transaction, workspaceId, user.data.id)),
    )
    .select("id,type,symbol,transaction_date,shares,amount,price,fees,created_at");
  if (inserted.error)
    return errorResult(
      [],
      `The import was not saved and your existing ledger is unchanged: ${inserted.error.message}`,
    );
  const rows = inserted.data as (TransactionRow & { created_at: string })[];
  const importedAt = rows[0].created_at;
  const ownRows = () =>
    client!
      .from("transactions")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.data.id);
  const removed = await ownRows().lt("created_at", importedAt);
  if (removed.error) {
    const undone = await ownRows().eq("created_at", importedAt);
    return errorResult(
      [],
      undone.error
        ? "The import was saved, but the previous ledger could not be removed. " +
            "Reload to review the combined ledger before importing again."
        : `The import was undone and your existing ledger is unchanged: ${removed.error.message}`,
    );
  }
  return { data: sortByDate(rows.map(transactionRowToTransaction)), error: null };
}

export async function loadWatchlistSymbols(
  workspaceId: string,
): Promise<WorkspaceResult<string[]>> {
  const user = await currentUser();
  if (user.error) return { data: [], error: user.error };
  const lists = await configuredClient()!
    .from("watchlists")
    .select("id,name")
    .eq("workspace_id", workspaceId)
    .eq("name", "Default")
    .limit(1)
    .maybeSingle();
  if (lists.error) return { data: [], error: lists.error };
  if (!lists.data) return { data: [], error: null };
  const items = await configuredClient()!
    .from("watchlist_items")
    .select("symbol")
    .eq("watchlist_id", (lists.data as WatchlistRow).id)
    .order("created_at", { ascending: true });
  return items.error
    ? { data: [], error: items.error }
    : { data: ((items.data ?? []) as WatchlistItemRow[]).map((item) => item.symbol), error: null };
}

export async function addWatchlistSymbol(
  workspaceId: string,
  symbol: string,
  client: SupabaseClient | null = configuredClient(),
): Promise<WorkspaceResult<null>> {
  const user = await currentUser(client);
  if (user.error) return { data: null, error: user.error };
  const list = await client!
    .from("watchlists")
    .upsert({ workspace_id: workspaceId, name: "Default" }, { onConflict: "workspace_id,name" })
    .select("id")
    .single();
  if (list.error) return { data: null, error: list.error };
  const added = await client!
    .from("watchlist_items")
    .upsert(
      { watchlist_id: (list.data as { id: string }).id, symbol },
      { onConflict: "watchlist_id,symbol", ignoreDuplicates: true },
    );
  return { data: null, error: added.error };
}

export async function removeWatchlistSymbol(
  workspaceId: string,
  symbol: string,
  client: SupabaseClient | null = configuredClient(),
): Promise<WorkspaceResult<null>> {
  const user = await currentUser(client);
  if (user.error) return { data: null, error: user.error };
  const list = await client!
    .from("watchlists")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("name", "Default")
    .single();
  if (list.error) return { data: null, error: list.error };
  const removed = await client!
    .from("watchlist_items")
    .delete()
    .eq("watchlist_id", (list.data as { id: string }).id)
    .eq("symbol", symbol);
  return { data: null, error: removed.error };
}

export type WorkspaceData = {
  workspaceId: string;
  transactions: Transaction[];
  watchlist: string[];
};

export async function loadWorkspaceData(): Promise<WorkspaceResult<WorkspaceData | null>> {
  try {
    const workspace = await findOrCreatePersonalWorkspace();
    if (workspace.error || !workspace.data)
      return { data: null, error: workspace.error ?? new Error("Could not open your workspace.") };
    const workspaceId = workspace.data.id;
    const [transactions, watchlist] = await Promise.all([
      loadWorkspaceTransactions(workspaceId),
      loadWatchlistSymbols(workspaceId),
    ]);
    const error = transactions.error ?? watchlist.error;
    if (error) return { data: null, error };
    return {
      data: { workspaceId, transactions: transactions.data, watchlist: watchlist.data },
      error: null,
    };
  } catch (error) {
    return errorResult(null, error instanceof Error ? error.message : "Could not load your data.");
  }
}

export async function addWorkspaceTransaction(
  workspaceId: string,
  transaction: Transaction,
): Promise<WorkspaceResult<Transaction>> {
  const user = await currentUser();
  if (user.error) return { data: null as never, error: user.error };
  const result = await configuredClient()!
    .from("transactions")
    .insert(transactionToRow(transaction, workspaceId, user.data.id))
    .select("id,type,symbol,transaction_date,shares,amount,price,fees")
    .single();
  if (result.error) return { data: null as never, error: result.error };
  return { data: transactionRowToTransaction(result.data as TransactionRow), error: null };
}

export async function deleteWorkspaceTransaction(
  workspaceId: string,
  transactionId: number,
): Promise<WorkspaceResult<null>> {
  const user = await currentUser();
  if (user.error) return { data: null, error: user.error };
  // Every UUID that transactionRowToTransaction turns into this id.
  const hex = transactionId.toString(16).padStart(12, "0");
  const prefix = `${hex.slice(0, 8)}-${hex.slice(8)}`;
  const deleted = await configuredClient()!
    .from("transactions")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.data.id)
    .gte("id", `${prefix}-0000-0000-000000000000`)
    .lte("id", `${prefix}-ffff-ffff-ffffffffffff`)
    .select("id");
  if (deleted.error) return { data: null, error: deleted.error };
  return deleted.data.length > 0
    ? { data: null, error: null }
    : errorResult(null, "Could not find that saved transaction.");
}
