import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { signOut } from "./auth";
import { ActivityView } from "./components/ActivityView";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Brand } from "./components/Brand";
import { DeleteAccountDialog } from "./components/DeleteAccountDialog";
import { HelpLink } from "./components/HelpLink";
import { LedgerWarning } from "./components/LedgerWarning";
import { OverviewView } from "./components/OverviewView";
import { PortfolioView } from "./components/PortfolioView";
import { TransactionDialog } from "./components/TransactionDialog";
import type { TransactionStart } from "./components/TransactionDialog";
import { WatchlistView } from "./components/WatchlistView";
import { defaultWatchlist, initialTransactions } from "./demoData";
import { dateLabel, greeting, initials, money } from "./format";
import { checkTicker } from "./liveMarketData";
import { effectiveStatus, summarizePrices } from "./marketData";
import {
  calculateReturns,
  findSaleNeeding,
  parseTransactions,
  serializeTransactions,
  sortByDate,
  splitLabel,
  transactionSummary,
  validateTransaction,
} from "./portfolio";
import type { Transaction, TransactionType } from "./portfolio";
import { useLiveQuotes } from "./useLiveQuotes";
import {
  addWatchlistSymbol,
  addWorkspaceTransaction,
  deleteWorkspaceTransaction,
  loadWorkspaceData,
  removeWatchlistSymbol,
  replaceWorkspaceTransactions,
} from "./workspaceData";

// These keep the app's former name so that data saved before the rename still loads.
const storageKey = "returns-cockpit.transactions.v1";
const watchlistStorageKey = "returns-cockpit.watchlist.v1";

// A null session means the local demo workspace.
export function Cockpit({
  session,
  onAccountDeleted,
}: {
  session: Session | null;
  onAccountDeleted?: () => void;
}) {
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const userId = session?.user.id;
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [dataError, setDataError] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    if (session) return [];
    const saved = localStorage.getItem(storageKey);
    return sortByDate<Transaction>(saved ? JSON.parse(saved) : initialTransactions);
  });
  const [transactionStart, setTransactionStart] = useState<TransactionStart | null>(null);
  const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);
  const addTransactionButtonRef = useRef<HTMLButtonElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingImport, setPendingImport] = useState<Transaction[] | null>(null);
  const [activeNav, setActiveNav] = useState("Overview");
  const [errors, setErrors] = useState<string[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    if (session) return [];
    const saved = localStorage.getItem(watchlistStorageKey);
    return saved ? JSON.parse(saved) : defaultWatchlist;
  });
  const [watchlistInput, setWatchlistInput] = useState("");
  const [importStatus, setImportStatus] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const closeTransactionModal = () => {
    setTransactionStart(null);
    setErrors([]);
  };
  const openTransactionModal = (start: TransactionStart) => {
    setErrors([]);
    setTransactionStart(start);
  };
  const recordSale = (symbol: string) => openTransactionModal({ type: "sell", symbol });
  const closeConfirmDialog = () => {
    setTransactionToDelete(null);
    setPendingImport(null);
    setErrors([]);
  };
  // The delete button that opened the confirmation, and where focus goes once its row is gone.
  const deleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const focusAfterDelete = useRef<{ list: Element | null; index: number } | null>(null);
  const [deleteNotice, setDeleteNotice] = useState("");
  const requestDelete = (transaction: Transaction, button: HTMLButtonElement) => {
    setErrors([]);
    setDeleteNotice("");
    deleteButtonRef.current = button;
    setTransactionToDelete(transaction);
  };
  useEffect(() => {
    const target = focusAfterDelete.current;
    if (!target) return;
    focusAfterDelete.current = null;
    // The row that moved into the deleted row's place, else the new last row, else Add.
    const buttons = target.list?.isConnected
      ? [...target.list.querySelectorAll<HTMLButtonElement>(".delete-button")]
      : [];
    (
      buttons[Math.min(target.index, buttons.length - 1)] ?? addTransactionButtonRef.current
    )?.focus();
  }, [transactions]);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadWorkspaceData().then((result) => {
      if (!active) return;
      if (result.error || !result.data) {
        setWorkspaceError(result.error?.message || "Could not load your workspace data.");
        return;
      }
      // Earlier versions mirrored signed-in data here, where the next person could see it.
      localStorage.removeItem(storageKey);
      localStorage.removeItem(watchlistStorageKey);
      setTransactions(result.data.transactions);
      setWatchlist(result.data.watchlist);
      setWorkspaceId(result.data.workspaceId);
    });
    return () => {
      active = false;
    };
  }, [userId, workspaceRetry]);
  const {
    priceSnapshots,
    addQuote,
    quotesError,
    quotesLoading,
    refreshCoolingDown,
    refreshQuotes,
  } = useLiveQuotes(userId, workspaceId, transactions, watchlist);
  const summary = calculateReturns(transactions, priceSnapshots);

  useEffect(() => {
    if (!userId) localStorage.setItem(storageKey, JSON.stringify(transactions));
  }, [userId, transactions]);
  useEffect(() => {
    if (!userId) localStorage.setItem(watchlistStorageKey, JSON.stringify(watchlist));
  }, [userId, watchlist]);

  const exportLedger = () => {
    const blob = new Blob([serializeTransactions(transactions)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "foliorecap-transactions.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const selectImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportStatus(null);
    try {
      const imported = parseTransactions(await file.text(), !!workspaceId);
      setErrors([]);
      setPendingImport(imported);
    } catch (error) {
      setImportStatus({
        type: "error",
        message: `Import rejected. ${error instanceof Error ? error.message : "Could not read this file."}`,
      });
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    let imported = pendingImport;
    if (workspaceId) {
      setErrors([]);
      setIsSaving(true);
      const result = await replaceWorkspaceTransactions(workspaceId, pendingImport);
      setIsSaving(false);
      if (result.error) {
        setErrors([result.error.message]);
        return;
      }
      imported = result.data;
    }
    setTransactions(imported);
    setImportStatus({
      type: "success",
      message: `Imported ${imported.length} transactions and saved them ${workspaceId ? "to your workspace" : "in this browser"}.`,
    });
    closeConfirmDialog();
  };

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get("type")) as TransactionType;
    const draft = {
      type,
      symbol: String(form.get("symbol") || "")
        .trim()
        .toUpperCase(),
      date: String(form.get("date") || ""),
      shares: Number(form.get("shares") || 0),
      amount: Number(form.get("amount") || 0),
      price: Number(form.get("price") || 0),
      fees: Number(form.get("fees") || 0),
    };
    const nextErrors = validateTransaction(draft, transactions, !!workspaceId);
    if (nextErrors.length) {
      setErrors(nextErrors);
      return;
    }
    const transaction = {
      id: Date.now(),
      ...draft,
      amount: draft.amount || draft.shares * draft.price,
    };
    if (workspaceId) {
      setErrors([]);
      setIsSaving(true);
      const isNewTicker =
        draft.type === "buy" &&
        effectiveStatus(priceSnapshots[draft.symbol]) === "unavailable" &&
        !transactions.some((item) => item.type === "buy" && item.symbol === draft.symbol);
      if (isNewTicker) {
        const check = await checkTicker(draft.symbol);
        if (check.snapshot) addQuote(check.snapshot);
        if (check.error) {
          setIsSaving(false);
          setErrors([check.error]);
          return;
        }
      }
      const result = await addWorkspaceTransaction(workspaceId, transaction);
      setIsSaving(false);
      if (result.error) {
        setErrors([`Could not save transaction: ${result.error.message}`]);
        return;
      }
      setTransactions((current) => sortByDate([...current, result.data]));
    } else setTransactions((current) => sortByDate([...current, transaction]));
    setErrors([]);
    closeTransactionModal();
  };

  const dependentSale = transactionToDelete
    ? findSaleNeeding(transactions, transactionToDelete.id)
    : null;

  const removeTransaction = async () => {
    if (!transactionToDelete || dependentSale) return;
    const id = transactionToDelete.id;
    if (workspaceId) {
      setErrors([]);
      setIsSaving(true);
      const result = await deleteWorkspaceTransaction(workspaceId, id);
      setIsSaving(false);
      if (result.error) {
        setErrors([`Could not delete transaction: ${result.error.message}`]);
        return;
      }
    }
    const button = deleteButtonRef.current;
    const list = button?.closest(".activity-list") ?? null;
    const index = list && button ? [...list.querySelectorAll(".delete-button")].indexOf(button) : 0;
    focusAfterDelete.current = { list, index: Math.max(index, 0) };
    setDeleteNotice(`Deleted ${transactionSummary(transactionToDelete)}.`);
    setTransactions((current) => current.filter((transaction) => transaction.id !== id));
    closeConfirmDialog();
  };

  const submitWatchlistSymbol = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const symbol = watchlistInput.trim().toUpperCase();
    if (!symbol || watchlist.includes(symbol)) return;
    setDataError("");
    if (workspaceId) {
      const result = await addWatchlistSymbol(workspaceId, symbol);
      if (result.error) {
        setDataError(`Could not save watchlist: ${result.error.message}`);
        return;
      }
    }
    setWatchlist((current) => (current.includes(symbol) ? current : [...current, symbol]));
    setWatchlistInput("");
  };

  const deleteWatchlistSymbol = async (symbol: string) => {
    setDataError("");
    if (workspaceId) {
      const result = await removeWatchlistSymbol(workspaceId, symbol);
      if (result.error) {
        setDataError(`Could not save watchlist: ${result.error.message}`);
        return;
      }
    }
    setWatchlist((current) => current.filter((item) => item !== symbol));
  };

  const handleSignOut = async () => {
    const result = await signOut();
    if (result.error) setDataError(`Could not sign out: ${result.error.message}`);
  };

  const priceSummary = summarizePrices(
    summary.holdings.map((holding) => holding.symbol),
    priceSnapshots,
  );

  if (session && !workspaceId)
    return (
      <main className="auth-shell">
        {workspaceError ? (
          <section className="auth-card" aria-labelledby="workspace-error-title">
            <h1 id="workspace-error-title">We could not load your workspace.</h1>
            <p className="auth-copy">
              Your saved data has not been changed. Nothing can be edited until it loads.
            </p>
            <p className="auth-status error" role="alert">
              {workspaceError}
            </p>
            <div className="confirm-actions workspace-error-actions">
              <button className="secondary-button" type="button" onClick={handleSignOut}>
                Sign out
              </button>
              <button
                className="primary-button"
                type="button"
                onClick={() => {
                  setWorkspaceError("");
                  setWorkspaceRetry((value) => value + 1);
                }}
              >
                Try again
              </button>
            </div>
          </section>
        ) : (
          <div className="auth-loading" role="status">
            Loading your workspace...
          </div>
        )}
      </main>
    );

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <Brand />
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {["Overview", "Portfolio", "Watchlist", "Activity"].map((item) => (
            <button
              className={activeNav === item ? "nav-item active" : "nav-item"}
              type="button"
              key={item}
              onClick={() => setActiveNav(item)}
            >
              <span className="nav-icon" aria-hidden="true">
                {item[0]}
              </span>
              {item}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand" role="img" aria-label="Foliorecap">
            folio<span>/</span>recap
          </div>
          <div className="breadcrumb">
            Workspace <span aria-hidden="true">/</span> {activeNav}
          </div>
          <div className="top-actions">
            <span className="workspace-status">
              {session ? "Signed in workspace" : "Local demo workspace"}
            </span>
            <span className="status-short">{session ? "Signed in" : "Demo"}</span>
            <HelpLink />
            {session && (
              <>
                <span className="account-email">{session.user.email}</span>
                <button
                  className="secondary-button sign-out-button"
                  type="button"
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </>
            )}
            <span className="avatar avatar-small" aria-hidden="true">
              {initials(session?.user.email)}
            </span>
          </div>
        </header>
        <p className="visually-hidden" role="status">
          {deleteNotice}
        </p>
        {(dataError || quotesError) && (
          <p className="auth-inline-error" role="alert">
            {dataError || quotesError}
          </p>
        )}
        <div className={`page-content view-${activeNav.toLowerCase()}`}>
          <section className="page-heading">
            <div>
              <p className="eyebrow">
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}{" "}
                <span className="market-status">
                  {quotesLoading ? "Loading quotes..." : priceSummary.label}
                </span>
              </p>
              <h1>{greeting()}</h1>
              <p className="muted">Here is your portfolio at a glance.</p>
              <p className="price-note">
                {priceSummary.label}. {priceSummary.detail}{" "}
                {quotesLoading && "Updating live quotes."}
              </p>
              {session && (
                <button
                  className="secondary-button quote-retry"
                  type="button"
                  onClick={refreshQuotes}
                  disabled={quotesLoading || refreshCoolingDown}
                >
                  {quotesLoading
                    ? "Loading quotes..."
                    : refreshCoolingDown
                      ? "Refresh available within a minute"
                      : "Refresh quotes"}
                </button>
              )}
            </div>
            <button
              ref={addTransactionButtonRef}
              className="primary-button"
              type="button"
              onClick={() => openTransactionModal({ type: "buy", symbol: "" })}
            >
              <span aria-hidden="true">+</span> Add transaction
            </button>
          </section>
          {activeNav !== "Watchlist" && <LedgerWarning transactions={transactions} />}
          {activeNav === "Overview" && (
            <OverviewView
              summary={summary}
              priceSnapshots={priceSnapshots}
              onRecordSale={recordSale}
              transactions={transactions}
              onDelete={requestDelete}
            />
          )}
          {activeNav === "Portfolio" && (
            <PortfolioView
              summary={summary}
              priceSnapshots={priceSnapshots}
              onRecordSale={recordSale}
            />
          )}
          {activeNav === "Watchlist" && (
            <WatchlistView
              watchlist={watchlist}
              input={watchlistInput}
              onInputChange={setWatchlistInput}
              onSubmit={submitWatchlistSymbol}
              onRemove={deleteWatchlistSymbol}
            />
          )}
          {activeNav === "Activity" && (
            <ActivityView
              transactions={transactions}
              importStatus={importStatus}
              onExport={exportLedger}
              onImportFile={selectImport}
              onDelete={requestDelete}
              importButtonRef={importButtonRef}
            />
          )}
          {session && (
            <footer className="account-footer">
              <button
                className="auth-link"
                type="button"
                onClick={() => setIsDeletingAccount(true)}
              >
                Delete account
              </button>
            </footer>
          )}
        </div>
      </main>
      {isDeletingAccount && onAccountDeleted && (
        <DeleteAccountDialog
          onDeleted={onAccountDeleted}
          onClose={() => setIsDeletingAccount(false)}
        />
      )}
      {transactionStart && (
        <TransactionDialog
          start={transactionStart}
          transactions={transactions}
          anyTicker={!!workspaceId}
          fallbackFocusRef={addTransactionButtonRef}
          busy={isSaving}
          errors={errors}
          onSubmit={addTransaction}
          onClose={closeTransactionModal}
        />
      )}
      {transactionToDelete && dependentSale && (
        <ConfirmDialog
          title={`This ${transactionToDelete.type} cannot be deleted yet`}
          confirmLabel="Delete"
          busy={false}
          errors={[]}
          onCancel={closeConfirmDialog}
          fallbackFocusRef={deleteButtonRef}
        >
          The sale of {dependentSale.shares} shares of {dependentSale.symbol} dated{" "}
          {dateLabel(dependentSale.date)} needs shares from this {transactionToDelete.type} dated{" "}
          {dateLabel(transactionToDelete.date)}. Without them, your returns would be wrong. To
          correct this {transactionToDelete.type}, first note the details of that sale. Delete the
          sale, then the {transactionToDelete.type}, and add both again. Other later sales may also
          need to be deleted first.
        </ConfirmDialog>
      )}
      {transactionToDelete && !dependentSale && (
        <ConfirmDialog
          title="Delete transaction?"
          confirmLabel="Delete"
          busy={isSaving}
          errors={errors}
          onConfirm={removeTransaction}
          onCancel={closeConfirmDialog}
          fallbackFocusRef={deleteButtonRef}
        >
          Delete the {transactionToDelete.type} transaction
          {transactionToDelete.symbol && ` for ${transactionToDelete.symbol}`} dated{" "}
          {dateLabel(transactionToDelete.date)}.{" "}
          {transactionToDelete.type === "buy" || transactionToDelete.type === "sell"
            ? `${transactionToDelete.shares} shares at ${money(transactionToDelete.price)}`
            : transactionToDelete.type === "split"
              ? `${splitLabel(transactionToDelete)} stock split`
              : money(transactionToDelete.amount)}
          . This cannot be undone.
        </ConfirmDialog>
      )}
      {pendingImport && (
        <ConfirmDialog
          title="Replace your ledger?"
          confirmLabel="Replace ledger"
          busy={isSaving}
          errors={errors}
          onConfirm={confirmImport}
          onCancel={closeConfirmDialog}
          fallbackFocusRef={importButtonRef}
        >
          The transactions in your ledger now ({transactions.length}) will be replaced by those in
          this file ({pendingImport.length}). Export first if you want to keep a copy. This cannot
          be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}
