import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Entry, Session } from "@tracker/contracts";
import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  CheckCheck,
  Heart,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Sparkles,
  Sprout,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "../../components/ui/button";
import { api } from "../../lib/api";
import { useDay } from "../../lib/use-day";
import { DateNavigation } from "../calendar/DateNavigation";
import { ProgressCalendar } from "../calendar/ProgressCalendar";
import { HistoryExport } from "../export/HistoryExport";
import { FocusTimer } from "../focus/FocusTimer";
import { DailyTools } from "../planning/DailyTools";
import { Checklist, type EntryChange } from "./Checklist";
import { ReminderPanel } from "./ReminderPanel";

const CompletionChart = lazy(() => import("../insights/CompletionChart"));
export function TrackerPage({
  session,
  online,
  onLogout,
}: {
  session: Session;
  online: boolean;
  onLogout: () => Promise<void>;
}) {
  const client = useQueryClient();
  const { day, selectDay, today } = useDay(session.workspace.timeZone);
  const [signingOut, setSigningOut] = useState(false);
  const identity = session.user.id;
  const entries = useQuery({
    queryKey: ["entries", identity, day],
    queryFn: ({ signal }) => api.entries(day, signal),
    enabled: online,
  });
  const insights = useQuery({
    queryKey: ["insights", identity, day],
    queryFn: ({ signal }) => api.insights(day, signal),
    enabled: online,
  });
  const kural = useQuery({
    queryKey: ["kural", day],
    queryFn: ({ signal }) => api.kural(day, signal),
    enabled: online,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const allEntries = entries.data ?? [];
  const completed = allEntries.filter((entry) => entry.completed).length;
  const percent = allEntries.length ? Math.round((completed / allEntries.length) * 100) : 0;
  const refresh = async (change: EntryChange) => {
    const key = ["entries", identity, "entry" in change ? change.entry.day : day];
    await client.cancelQueries({ queryKey: key, exact: true });
    const active = client.getQueryData<Session | null>(["session"]);
    if (active?.workspace.id !== session.workspace.id || active.user.id !== identity) return;
    client.setQueryData<Entry[]>(key, (current) => {
      if (!current) return undefined;
      if ("removedId" in change) return current.filter((entry) => entry.id !== change.removedId);
      const exists = current.some((entry) => entry.id === change.entry.id);
      return exists
        ? current.map((entry) => (entry.id === change.entry.id ? change.entry : entry))
        : [...current, change.entry];
    });
    // A panel action may cancel the first fetch of a newly selected date.
    if (client.getQueryData(key) === undefined)
      void client.invalidateQueries({ queryKey: key, exact: true });
    // Cached mutation results are authoritative; derived totals refresh in the background.
    void client.invalidateQueries({ queryKey: ["insights", identity] });
    void client.invalidateQueries({ queryKey: ["progress", identity] });
    void client.invalidateQueries({ queryKey: ["carry", identity] });
    client.setQueryData<Entry[]>(["reminders", identity], (current) =>
      current?.filter(
        (entry) => entry.id !== ("entry" in change ? change.entry.id : change.removedId),
      ),
    );
    void client.invalidateQueries({ queryKey: ["reminders", identity] });
  };
  const fullDate = new Date(`${day}T12:00:00Z`).toLocaleDateString("en", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const logout = async () => {
    setSigningOut(true);
    try {
      await onLogout();
    } finally {
      setSigningOut(false);
    }
  };
  const brand = (
    <a className="brand" href="/">
      <span className="brand-mark">d.</span>daymark<span className="brand-dot">®</span>
    </a>
  );
  return (
    <div className="app-layout">
      <aside className="sidebar">
        {brand}
        <p className="nav-caption">YOUR WORKSPACE</p>
        <nav className="side-nav" aria-label="Main navigation">
          <button type="button" className="active" onClick={() => selectDay(today)}>
            <LayoutDashboard />
            My day<span className="nav-tag">DAILY</span>
          </button>
          <button
            type="button"
            onClick={() => {
              document.querySelector<HTMLInputElement>('[aria-label="Selected date"]')?.focus();
            }}
          >
            <CalendarDays />
            Calendar
          </button>
          <a href="#insights">
            <ChartNoAxesColumnIncreasing />
            Insights
          </a>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <Sprout size={23} />
            <p>
              <strong>Progress, at your pace.</strong>Small things, done with care, make a good day.
            </p>
          </div>
          <div className="account">
            <span className="avatar">{session.user.email.slice(0, 2)}</span>
            <div className="account-info">
              <strong>{session.user.email}</strong>
              <small>Personal workspace</small>
            </div>
            <button
              type="button"
              aria-label="Sign out"
              disabled={signingOut}
              onClick={() => void logout()}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            My workspace <span>/ &nbsp; My day</span>
          </div>
          <div className="mobile-brand">{brand}</div>
          <div className="private-badge">
            <LockKeyhole />
            Your private space
          </div>
          <div className="mobile-brand mobile-account">
            <span className="avatar" title={session.user.email}>
              {session.user.email.slice(0, 2)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              disabled={signingOut}
              onClick={() => void logout()}
            >
              <LogOut />
            </Button>
          </div>
        </header>
        <main className="main-content" id="main-content">
          <div className="page-heading">
            <div>
              <span className="date-label">
                {day === today ? "A FRESH START" : "YOUR DAILY JOURNAL"}
              </span>
              <h1>Make room for a good day.</h1>
              <p className="muted">A little focus. A little nourishment. All in one place.</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="today-button"
              onClick={() => selectDay(today)}
            >
              <CalendarDays />
              Today
            </Button>
          </div>
          <section className="kural-card" aria-label="Daily Thirukkural">
            {kural.data ? (
              <>
                <div>
                  <span className="eyebrow">
                    <Sparkles size={14} /> A LITTLE WISDOM · KURAL {kural.data.number}
                  </span>
                  <p className="kural-tamil" lang="ta">
                    {kural.data.line1}
                    <br />
                    {kural.data.line2}
                  </p>
                </div>
                <div className="kural-meaning">
                  <p>{kural.data.meaning}</p>
                  <a href={kural.data.source} target="_blank" rel="noreferrer">
                    {kural.data.attribution}
                  </a>
                </div>
              </>
            ) : (
              <p className="muted mb-0">
                {kural.isError
                  ? "Today's Thirukkural couldn't be loaded."
                  : !online
                    ? "Connect to load the daily Thirukkural."
                    : "A little wisdom is on its way…"}
              </p>
            )}
          </section>
          <div className="date-controls">
            <div className="daily-summary">
              <div>
                <h2 className="section-title">
                  {day === today ? "Today's little intentions" : "Your little intentions"}
                </h2>
                <span>
                  {completed} of {allEntries.length} completed
                </span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Daily completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <div className="progress-fill" style={{ width: `${percent}%` }} />
              </div>
            </div>
            <DateNavigation day={day} today={today} onSelect={selectDay} />
          </div>
          <p className="sr-only" aria-live="polite">
            Selected day: {fullDate}
          </p>
          {entries.isError && (
            <div className="error-message" role="alert">
              Couldn't load this day's entries.{" "}
              <button
                type="button"
                className="underline"
                disabled={!online}
                onClick={() => void entries.refetch()}
              >
                Try again
              </button>
            </div>
          )}
          <DailyTools
            key={`planning-${day}`}
            session={session}
            day={day}
            entries={allEntries}
            online={online && !entries.isError}
            loading={entries.isPending}
          />
          <div className="checklist-grid">
            {(["task", "food"] as const).map((kind) => (
              <Checklist
                key={`${day}-${kind}`}
                kind={kind}
                identity={identity}
                entries={allEntries.filter((entry) => entry.kind === kind)}
                day={day}
                online={online && !entries.isError}
                loading={entries.isPending}
                onChange={refresh}
              />
            ))}
          </div>
          <ReminderPanel
            identity={identity}
            online={online}
            onChange={(entry) => refresh({ entry })}
            onSelectDay={selectDay}
          />
          <div className="productivity-grid">
            <FocusTimer key={`focus-${day}`} entries={allEntries} />
            <ProgressCalendar identity={identity} day={day} online={online} onSelect={selectDay} />
          </div>
          <HistoryExport key={`export-${day}`} session={session} day={day} online={online} />
          <section className="insights-card" id="insights" aria-label="Weekly insights">
            <div className="insights-heading">
              <div>
                <h2>Your week, a little clearer.</h2>
                <p>Seven days of small wins · ending {day}</p>
              </div>
              <div className="legend">
                <span>
                  <i />
                  Tasks
                </span>
                <span>
                  <i className="green" />
                  Food
                </span>
              </div>
            </div>
            {insights.isError ? (
              <div className="error-message mt-4" role="alert">
                Couldn't load your weekly progress.{" "}
                <button
                  type="button"
                  className="underline"
                  disabled={!online}
                  onClick={() => void insights.refetch()}
                >
                  Try again
                </button>
              </div>
            ) : insights.data ? (
              <Suspense fallback={<div className="loading-block">Preparing your progress…</div>}>
                <CompletionChart data={insights.data} />
              </Suspense>
            ) : (
              <div className="loading-block">
                {online ? "Gathering your small wins…" : "Connect to load your weekly progress."}
              </div>
            )}
          </section>
          <p className="page-footnote">
            <Heart size={13} />
            Showing up is a good place to start.
            <CheckCheck size={14} />
          </p>
        </main>
      </div>
    </div>
  );
}
