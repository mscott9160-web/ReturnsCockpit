import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getCurrentSession } from "./auth";
import { Cockpit } from "./Cockpit";
import { AuthScreen } from "./components/AuthScreen";
import { isSupabaseConfigured, supabase } from "./supabase";
import "./App.css";

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [authError, setAuthError] = useState("");
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let mounted = true;
    getCurrentSession().then((result) => {
      if (!mounted) return;
      setSession(result.data.session);
      if (result.error) setAuthError(result.error.message);
      setAuthLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) setSession(nextSession);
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
  if (!session) return <AuthScreen initialError={authError} />;
  // Keyed by user so no portfolio state survives a sign-out or account change.
  return <Cockpit key={session.user.id} session={session} />;
}

export default App;
