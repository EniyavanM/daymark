import type { Entry } from "@tracker/contracts";
import { Bell } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { reminderInput, reminderInputLimits, reminderTimestamp } from "./reminder-time";

export function TaskReminder({
  entry,
  disabled,
  editing,
  time,
  onEdit,
  onSave,
}: {
  entry: Entry;
  disabled: boolean;
  editing: boolean;
  time: string;
  onEdit: (time: string | null) => void;
  onSave: (reminderAt: string | null) => void;
}) {
  const [error, setError] = useState("");
  return (
    <div className="task-reminder">
      {editing ? (
        <form
          className="reminder-editor"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              const timestamp = reminderTimestamp(time);
              setError("");
              onSave(timestamp);
            } catch (problem) {
              setError(
                problem instanceof Error ? problem.message : "Choose a valid reminder time.",
              );
            }
          }}
        >
          <label htmlFor={`reminder-${entry.id}`}>
            Reminder — your device time
            <Input
              id={`reminder-${entry.id}`}
              type="datetime-local"
              aria-label={`Reminder date and time for ${entry.name}`}
              aria-describedby={`reminder-help-${entry.id}`}
              aria-invalid={Boolean(error)}
              value={time}
              onChange={(event) => {
                setError("");
                onEdit(event.target.value);
              }}
              {...reminderInputLimits()}
              required={!entry.reminderAt}
              disabled={disabled}
            />
          </label>
          <p id={`reminder-help-${entry.id}`} className="sr-only">
            Use your device's local time zone.
          </p>
          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}
          <div className="reminder-editor-actions">
            <Button type="submit" size="sm" disabled={disabled || (!time && !entry.reminderAt)}>
              Save reminder
            </Button>
            {entry.reminderAt && (
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => onSave(null)}>
                Remove reminder
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onEdit(null)}>
              Cancel reminder
            </Button>
          </div>
        </form>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled || entry.completed}
          aria-label={`${entry.reminderAt ? "Edit" : "Set"} reminder for ${entry.name}`}
          onClick={() => {
            setError("");
            onEdit(reminderInput(entry.reminderAt ?? new Date(Date.now() + 3600000).toISOString()));
          }}
        >
          <Bell aria-hidden="true" />
          {entry.reminderAt
            ? new Date(entry.reminderAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })
            : "Add reminder"}
        </Button>
      )}
    </div>
  );
}
