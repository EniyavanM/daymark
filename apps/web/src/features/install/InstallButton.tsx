import { useRegisterSW } from "virtual:pwa-register/react";
import { Download, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(
    window.matchMedia("(display-mode: standalone)").matches,
  );
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  useEffect(() => {
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    if (!prompt) {
      setOpen(!open);
      return;
    }
    await prompt.prompt();
    const choice = await prompt.userChoice;
    setPrompt(null);
    if (choice.outcome === "accepted") setOpen(false);
  }
  if (installed && !needRefresh) return null;
  return (
    <div className="install-ui">
      {needRefresh && (
        <div className="install-panel" role="status">
          <h2>A fresh version is ready.</h2>
          <p>Finish any unsaved changes, then refresh.</p>
          <Button size="sm" onClick={() => void updateServiceWorker(true)}>
            <RefreshCw />
            Update app
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Dismiss update"
            onClick={() => setNeedRefresh(false)}
          >
            <X />
          </Button>
        </div>
      )}
      {open && (
        <div className="install-panel">
          <h2>Keep Daymark close.</h2>
          <p>
            On iPhone or iPad, open in Safari and choose Share → Add to Home Screen. On Android or
            desktop, use your browser's install option when available.
          </p>
          <p>Daymark needs a connection to sign in and save your day.</p>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Got it
          </Button>
        </div>
      )}
      {!installed && (
        <Button size="sm" variant="outline" onClick={() => void install()}>
          <Download />
          {prompt ? "Install app" : "Get the app"}
        </Button>
      )}
    </div>
  );
}
