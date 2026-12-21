import { useRef } from "react";
import type { ChangeEvent } from "react";
import type { Transaction } from "../portfolio";
import { ActivityList } from "./ActivityList";

export function ActivityView({
  transactions,
  importStatus,
  onExport,
  onImportFile,
  onDelete,
}: {
  transactions: Transaction[];
  importStatus: { type: "error" | "success"; message: string } | null;
  onExport: () => void;
  onImportFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onDelete: (transaction: Transaction, button: HTMLButtonElement) => void;
}) {
  const importInputRef = useRef<HTMLInputElement>(null);
  return (
    <section className="panel view-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">FULL LEDGER</p>
          <h2>Transaction activity</h2>
        </div>
        <span className="panel-note">{transactions.length} transactions</span>
      </div>
      <div className="top-actions">
        <button className="secondary-button" type="button" onClick={onExport}>
          Export JSON
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => importInputRef.current?.click()}
        >
          Import JSON
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          onChange={onImportFile}
          hidden
        />
      </div>
      {importStatus && (
        <p
          className={`auth-status ${importStatus.type}`}
          role={importStatus.type === "error" ? "alert" : "status"}
        >
          {importStatus.message}
        </p>
      )}
      <ActivityList transactions={transactions} onDelete={onDelete} />
    </section>
  );
}
