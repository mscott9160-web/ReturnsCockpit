import { Component, useEffect, useRef } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { reportError } from "../errorReporting";
import { Brand } from "./Brand";

// The demo keeps its data in the browser, under the app's former name.
const demoKeys = () =>
  Object.keys(localStorage).filter((key) => key.startsWith("returns-cockpit."));

function CrashScreen({ onClearDemo }: { onClearDemo: (() => void) | null }) {
  const reloadRef = useRef<HTMLButtonElement>(null);
  useEffect(() => reloadRef.current?.focus(), []);
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="crash-title">
        <Brand className="auth-brand" />
        <h1 id="crash-title">Something went wrong.</h1>
        <p className="auth-copy">
          Foliorecap stopped because of an error. Nothing you saved has been changed. Reloading the
          page usually fixes this.
        </p>
        <button
          ref={reloadRef}
          className="primary-button auth-submit"
          type="button"
          onClick={() => window.location.reload()}
        >
          Reload page
        </button>
        {onClearDemo && (
          <div className="crash-reset">
            <p className="auth-copy">
              If it happens again, the demo data saved in this browser may be damaged. Clearing it
              permanently removes the transactions and watchlist you entered in the demo and starts
              again with sample data. Accounts are not affected.
            </p>
            <button className="secondary-button" type="button" onClick={onClearDemo}>
              Clear demo data and reload
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

// Shown instead of a blank page when the app fails while drawing the screen.
export class CrashBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Foliorecap crashed:", error, info.componentStack);
    reportError(error);
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    const clearDemo = () => {
      for (const key of demoKeys()) localStorage.removeItem(key);
      window.location.reload();
    };
    return <CrashScreen onClearDemo={demoKeys().length > 0 ? clearDemo : null} />;
  }
}
