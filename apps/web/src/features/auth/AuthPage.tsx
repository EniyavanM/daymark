import { useMutation } from "@tanstack/react-query";
import { credentialsSchema } from "@tracker/contracts";
import { Check, Leaf, LockKeyhole, Sparkles } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

export function AuthPage({
  online,
  onAuthenticate,
}: {
  online: boolean;
  onAuthenticate: (
    mode: "login" | "register",
    input: { email: string; password: string },
  ) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [validation, setValidation] = useState<{ email?: string; password?: string }>({});
  const mutation = useMutation({
    mutationFn: (input: { email: string; password: string }) => onAuthenticate(mode, input),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || mutation.isPending) return;
    mutation.reset();
    const result = credentialsSchema.safeParse({ email, password });
    if (!result.success) {
      const errors = {
        email: result.error.issues.find((issue) => issue.path[0] === "email")?.message,
        password: result.error.issues.find((issue) => issue.path[0] === "password")?.message,
      };
      setValidation(errors);
      const field = event.currentTarget.elements.namedItem(errors.email ? "email" : "password");
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    setValidation({});
    mutation.mutate(result.data);
  }
  return (
    <main className="auth-layout">
      <section className="auth-story" aria-label="About Daymark">
        <a href="/" className="brand">
          <span className="brand-mark">d.</span>daymark<span className="brand-dot">®</span>
        </a>
        <div className="auth-story-content">
          <span className="eyebrow light">
            <Sparkles size={15} /> SMALL STEPS. BETTER DAYS.
          </span>
          <h2>
            A little intention,
            <br />
            every day.
          </h2>
          <p>
            Your tasks, your meals, your moments of progress.
            <br className="desktop-only" /> A quiet place to make each day your own.
          </p>
          <div className="preview-stack" aria-hidden="true">
            <div className="preview-card">
              <span className="preview-icon">
                <Check size={20} />
              </span>
              <div>
                <strong>Make time for a walk</strong>
                <small>One good thing, done.</small>
              </div>
              <span className="mini-tag">TODAY</span>
            </div>
            <div className="preview-card second">
              <span className="preview-icon green">
                <Leaf size={20} />
              </span>
              <div>
                <strong>Nourish your day</strong>
                <small>Little habits add up.</small>
              </div>
              <span className="mini-check">✓</span>
            </div>
          </div>
        </div>
        <p className="auth-foot">A fresh start is always one day away.</p>
      </section>
      <section className="auth-form-section">
        <div className="auth-form-wrap">
          <span className="eyebrow">YOUR DAILY SPACE</span>
          <h1>{mode === "login" ? "Welcome back." : "Start your next chapter."}</h1>
          <p className="muted">
            {mode === "login"
              ? "A new day. A little more possibility."
              : "Create your own private space for better days."}
          </p>
          <form onSubmit={submit} className="auth-form" noValidate>
            <div>
              <label htmlFor="email">Email address</label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setValidation((current) => ({ ...current, email: undefined }));
                }}
                aria-invalid={Boolean(validation.email)}
                aria-describedby={validation.email ? "email-error" : undefined}
                placeholder="you@example.com"
                disabled={!online || mutation.isPending}
              />
              {validation.email && (
                <p id="email-error" className="error-message" role="alert">
                  {validation.email}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="password">Password</label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setValidation((current) => ({ ...current, password: undefined }));
                }}
                aria-invalid={Boolean(validation.password)}
                aria-describedby={
                  [
                    mode === "register" ? "password-hint" : "",
                    validation.password ? "password-error" : "",
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                placeholder={mode === "register" ? "At least 12 characters" : "Your password"}
                disabled={!online || mutation.isPending}
              />
              {mode === "register" && (
                <p id="password-hint" className="muted text-sm">
                  Use 12–128 characters.
                </p>
              )}
              {validation.password && (
                <p id="password-error" className="error-message" role="alert">
                  {validation.password}
                </p>
              )}
            </div>
            {mutation.error && (
              <p className="error-message" role="alert">
                {mutation.error.message}
              </p>
            )}
            <Button type="submit" className="w-full h-12" disabled={!online || mutation.isPending}>
              {mutation.isPending
                ? "Opening your space…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </Button>
          </form>
          <p className="auth-switch">
            {mode === "login" ? "New to Daymark?" : "Already have an account?"}{" "}
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setValidation({});
                mutation.reset();
              }}
            >
              {mode === "login" ? "Create an account" : "Sign in instead"}
            </button>
          </p>
          <div className="privacy-note">
            <LockKeyhole size={16} />
            <span>Just for you. Your workspace stays private.</span>
          </div>
        </div>
      </section>
    </main>
  );
}
