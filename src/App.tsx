import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getCurrentSession, readAuthLink } from "./auth";
import { Cockpit } from "./Cockpit";
import { AuthScreen } from "./components/AuthScreen";
import type { AuthStatus } from "./components/AuthScreen";
import { NewPasswordScreen } from "./components/NewPasswordScreen";
import { isSupabaseConfigured, supabase } from "./supabase";
import "./App.css";

// Read before the Supabase client clears it from the address.
const authLink = readAuthLink(window.location.hash);

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [notice, setNotice] = useState<AuthStatus | null>(
    authLink.error ? { type: "error", message: authLink.error } : null,
  );
  const [isRecovering, setIsRecovering] = useState(authLink.recovery);
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    if (authLink.error) window.history.replaceState(null, "", window.location.pathname);
    let mounted = true;
    getCurrentSession().then((result) => {
      if (!mounted) return;
      setSession(result.data.session);
      if (result.error) setNotice({ type: "error", message: result.error.message });
      setAuthLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === "PASSWORD_RECOVERY") setIsRecovering(true);
      if (nextSession) setNotice(null);
      setSession(nextSession);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (!isSupabaseConfigured) return <Cockpit session={null} />;
  if (authLoading)
    return (
      <main className="auth-shell">
        <div className="auth-loading" role="status">
          Checking your session...
        </div>
      </main>
    );
  if (!session) return <AuthScreen initialStatus={notice} />;
  if (isRecovering) return <NewPasswordScreen onDone={() => setIsRecovering(false)} />;
  // Keyed by user so no portfolio state survives a sign-out or account change.
  return (
    <Cockpit
      key={session.user.id}
      session={session}
      onAccountDeleted={() => {
        setNotice({ type: "success", message: "Your account and its data were deleted." });
        setSession(null);
      }}
    />
  );
}

export default App;
