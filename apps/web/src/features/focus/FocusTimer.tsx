import type { Entry } from "@tracker/contracts";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { remainingTime, timerLabel } from "./timer";

const focusDuration = 25 * 60000,
  breakDuration = 5 * 60000;
export function FocusTimer({ entries }: { entries: Entry[] }) {
  const [task, setTask] = useState(""),
    [mode, setMode] = useState<"focus" | "break">("focus"),
    [remaining, setRemaining] = useState(focusDuration),
    [deadline, setDeadline] = useState<number | null>(null),
    [started, setStarted] = useState(false);
  const tasks = entries.filter((entry) => entry.kind === "task" && !entry.completed);
  const duration = mode === "focus" ? focusDuration : breakDuration;
  useEffect(() => {
    if (deadline === null) return;
    const update = () => {
      const next = remainingTime(deadline, Date.now(), duration);
      setRemaining(next);
      if (next === 0) setDeadline(null);
    };
    update();
    const interval = setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [deadline, duration]);
  useEffect(() => {
    if (task && !entries.some((entry) => entry.id === task && !entry.completed)) {
      setTask("");
      setDeadline(null);
      setRemaining(focusDuration);
      setMode("focus");
      setStarted(false);
    }
  }, [entries, task]);
  const finished = started && remaining === 0;
  function reset() {
    setDeadline(null);
    setRemaining(focusDuration);
    setMode("focus");
    setStarted(false);
  }
  return (
    <section className="feature-card focus-card" aria-label="Focus timer">
      <h2>One task, a little focus.</h2>
      <p className="muted text-sm">
        25 minutes of focus, then a 5-minute break. Timer runs in this open app; it does not
        complete tasks automatically.
      </p>
      <label htmlFor="focus-task">Focus task</label>
      <select
        id="focus-task"
        value={task}
        disabled={deadline !== null}
        onChange={(event) => {
          setTask(event.target.value);
          reset();
        }}
      >
        <option value="">Choose an unfinished task</option>
        {tasks.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </select>
      <div
        className="focus-readout"
        role="timer"
        aria-label={mode === "focus" ? "Focus time remaining" : "Break time remaining"}
        aria-live="off"
      >
        {timerLabel(remaining)}
      </div>
      <div className="feature-actions">
        {deadline !== null ? (
          <Button
            onClick={() => {
              setRemaining(remainingTime(deadline, Date.now(), duration));
              setDeadline(null);
            }}
          >
            Pause timer
          </Button>
        ) : !finished ? (
          <Button
            disabled={!task}
            onClick={() => {
              setStarted(true);
              setDeadline(Date.now() + remaining);
            }}
          >
            {started ? "Resume timer" : "Start focus"}
          </Button>
        ) : null}
        <Button variant="outline" onClick={reset}>
          Reset timer
        </Button>
        {finished && mode === "focus" && (
          <Button
            variant="secondary"
            onClick={() => {
              setMode("break");
              setRemaining(breakDuration);
              setDeadline(Date.now() + breakDuration);
            }}
          >
            Start 5-minute break
          </Button>
        )}
      </div>
      {finished && (
        <p role="status">
          {mode === "focus"
            ? "Focus session complete."
            : "Break complete. Ready for another focus session?"}
        </p>
      )}
    </section>
  );
}
