import { useIsMutating, useMutation, useQuery } from "@tanstack/react-query";
import type { Entry } from "@tracker/contracts";
import { Bell } from "lucide-react";
import { Button } from "../../components/ui/button";
import { api } from "../../lib/api";

export function ReminderPanel({
  identity,
  online,
  onChange,
  onSelectDay,
}: {
  identity: string;
  online: boolean;
  onChange: (entry: Entry) => Promise<void>;
  onSelectDay: (day: string) => void;
}) {
  const reminders = useQuery({
    queryKey: ["reminders", identity],
    queryFn: ({ signal }) => api.reminders(signal),
    enabled: online,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
  });
  const checklistChanges = useIsMutating({ mutationKey: ["checklist-action", identity] });
  const bulkChanges = useIsMutating({ mutationKey: ["bulk-action", identity] });
  const mutation = useMutation({
    mutationKey: ["reminder-action", identity],
    mutationFn: ({ id, action }: { id: string; action: "complete" | "dismiss" }) =>
      api.update(id, action === "complete" ? { completed: true } : { reminderAt: null }),
    onSuccess: onChange,
  });
  const disabled = !online || mutation.isPending || checklistChanges > 0 || bulkChanges > 0;
  return (
    <section className="reminders-card" aria-label="Task reminders">
      <h2>
        <Bell size={18} aria-hidden="true" />
        Task reminders
      </h2>
      <p className="muted text-sm">
        Reminders appear here while Daymark is open. Checks run about once a minute when online.
      </p>
      {reminders.isError ? (
        <p className="error-message" role="alert">
          Couldn't check reminders.{" "}
          <Button
            size="sm"
            variant="ghost"
            disabled={!online}
            onClick={() => void reminders.refetch()}
          >
            Retry reminders
          </Button>
        </p>
      ) : reminders.data?.length ? (
        <ul className="reminder-list">
          {reminders.data.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{entry.name}</strong>
                <small>
                  Task date: {entry.day} · Reminder:{" "}
                  {new Date(entry.reminderAt ?? "").toLocaleString()}
                </small>
              </div>
              <div className="reminder-editor-actions">
                <Button size="sm" variant="ghost" onClick={() => onSelectDay(entry.day)}>
                  View task
                </Button>
                <Button
                  size="sm"
                  disabled={disabled}
                  aria-label={`Complete ${entry.name}`}
                  onClick={() => mutation.mutate({ id: entry.id, action: "complete" })}
                >
                  Complete
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  aria-label={`Dismiss reminder for ${entry.name}`}
                  onClick={() => mutation.mutate({ id: entry.id, action: "dismiss" })}
                >
                  Dismiss
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted text-sm">
          {reminders.isPending && online
            ? "Checking reminders…"
            : !online
              ? "Connect to check reminders."
              : "No reminders due."}
        </p>
      )}
      {reminders.data?.length === 100 && (
        <p className="muted text-sm">
          Showing the first 100 due reminders. Complete or dismiss some to see more.
        </p>
      )}
      {mutation.isPending && <p role="status">Saving reminder…</p>}
      {mutation.error && (
        <p className="error-message" role="alert">
          {mutation.error.message}
        </p>
      )}
    </section>
  );
}
