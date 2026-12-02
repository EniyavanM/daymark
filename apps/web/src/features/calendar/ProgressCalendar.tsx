import { useQuery } from "@tanstack/react-query";
import { MAX_TRACKING_DAY, MIN_TRACKING_DAY } from "@tracker/contracts";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { api } from "../../lib/api";

export function ProgressCalendar({
  identity,
  day,
  online,
  onSelect,
}: {
  identity: string;
  day: string;
  online: boolean;
  onSelect: (day: string) => void;
}) {
  const [month, setMonth] = useState(day.slice(0, 7));
  const year = Number(month.slice(0, 4)),
    numericMonth = Number(month.slice(5, 7));
  const end = `${month}-${new Date(Date.UTC(year, numericMonth, 0)).getUTCDate()}`;
  const progress = useQuery({
    queryKey: ["progress", identity, month],
    queryFn: ({ signal }) => api.progress(`${month}-01`, end, signal),
    enabled: online,
  });
  const offset = (new Date(`${month}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  return (
    <section
      className="feature-card progress-card"
      id="progress-calendar"
      aria-label="Progress calendar"
    >
      <h2>Your progress, day by day.</h2>
      <label htmlFor="progress-month">Progress month</label>
      <Input
        id="progress-month"
        type="month"
        min={MIN_TRACKING_DAY.slice(0, 7)}
        max={MAX_TRACKING_DAY.slice(0, 7)}
        value={month}
        onChange={(event) => {
          if (
            /^\d{4}-\d{2}$/.test(event.target.value) &&
            event.target.value >= MIN_TRACKING_DAY.slice(0, 7) &&
            event.target.value <= MAX_TRACKING_DAY.slice(0, 7)
          )
            setMonth(event.target.value);
        }}
      />
      <p className="muted text-sm">Tasks and food combined. Choose a day to open its checklist.</p>
      {progress.isError ? (
        <p role="alert" className="error-message">
          Couldn't load progress.{" "}
          <Button variant="ghost" disabled={!online} onClick={() => void progress.refetch()}>
            Retry progress
          </Button>
        </p>
      ) : progress.isPending ? (
        <p role="status">{online ? "Loading progress…" : "Connect to load progress."}</p>
      ) : (
        <>
          <div className="progress-calendar-grid">
            <span aria-hidden="true">Mon</span>
            <span aria-hidden="true">Tue</span>
            <span aria-hidden="true">Wed</span>
            <span aria-hidden="true">Thu</span>
            <span aria-hidden="true">Fri</span>
            <span aria-hidden="true">Sat</span>
            <span aria-hidden="true">Sun</span>
            {progress.data.map((item, index) => {
              const percent = item.total ? Math.round((item.completed / item.total) * 100) : 0;
              return (
                <button
                  type="button"
                  key={item.day}
                  className={`progress-day level-${item.total === 0 ? "empty" : percent === 100 ? "full" : percent >= 50 ? "half" : percent > 0 ? "some" : "zero"}`}
                  style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  aria-label={`${item.day}: ${item.total ? `${item.completed} of ${item.total} completed (${percent}%)` : "no entries"}`}
                  aria-pressed={item.day === day}
                  onClick={() => onSelect(item.day)}
                >
                  <strong>{Number(item.day.slice(-2))}</strong>
                  <small>{item.total ? `${percent}%` : "—"}</small>
                </button>
              );
            })}
          </div>
          <p className="muted text-sm">
            — No entries · 0% Unfinished · Darker colour means more completed.
          </p>
        </>
      )}
    </section>
  );
}
