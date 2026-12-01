import { Button } from "../components/ui/button";
import { AuthPage } from "../features/auth/AuthPage";
import { TrackerPage } from "../features/daily-tracker/TrackerPage";
import { InstallButton } from "../features/install/InstallButton";
import { useSession } from "./use-session";

export function App() {
  const {
    session,
    online,
    notice,
    setNotice,
    logoutPending,
    authenticating,
    logout,
    authenticate,
    retry,
  } = useSession();
  return (
    <>
      {!online && (
        <div role="alert" className="network-banner">
          You're offline. Connect to sign in, load your history, or save changes.
        </div>
      )}
      {notice && (
        <div role="status" className="notice-banner">
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice">
            ×
          </button>
        </div>
      )}
      {logoutPending ? (
        <main className="center-state">
          <h1>Finish signing out.</h1>
          <p>Your workspace is locked until server logout is confirmed.</p>
          <Button onClick={() => void logout()} disabled={!online}>
            Retry sign out
          </Button>
        </main>
      ) : session.isPending || authenticating ? (
        <main className="center-state">
          <span className="brand-mark">d.</span>
          <p>Opening your day…</p>
        </main>
      ) : session.isError ? (
        <main className="center-state">
          <h1>Let's reconnect.</h1>
          <p>Couldn't connect to your workspace. Your saved entries are safe.</p>
          <Button onClick={() => void retry()} disabled={!online}>
            Try again
          </Button>
        </main>
      ) : session.data ? (
        <TrackerPage
          key={session.data.user.id}
          session={session.data}
          online={online}
          onLogout={logout}
        />
      ) : (
        <AuthPage online={online} onAuthenticate={authenticate} />
      )}
      <InstallButton />
    </>
  );
}
