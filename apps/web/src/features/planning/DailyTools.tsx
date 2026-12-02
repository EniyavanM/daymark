import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Entry, MIN_TRACKING_DAY, type Session, shiftDay } from "@tracker/contracts";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { api } from "../../lib/api";

type Action =
  | { type: "carry"; ids: string[]; source: string }
  | { type: "save"; name: string }
  | { type: "apply" | "delete"; id: string };
export function DailyTools({
  session,
  day,
  entries,
  online,
  loading,
}: {
  session: Session;
  day: string;
  entries: Entry[];
  online: boolean;
  loading: boolean;
}) {
  const identity = session.user.id,
    client = useQueryClient();
  const [open, setOpen] = useState(false),
    [source, setSource] = useState(day > MIN_TRACKING_DAY ? shiftDay(day, -1) : day),
    [selected, setSelected] = useState<string[]>([]),
    [name, setName] = useState(""),
    [notice, setNotice] = useState("");
  const templates = useQuery({
    queryKey: ["templates", identity],
    queryFn: ({ signal }) => api.templates(signal),
    enabled: online && open,
  });
  const previous = useQuery({
    queryKey: ["carry", identity, source],
    queryFn: ({ signal }) => api.entries(source, signal),
    enabled: online && open && source < day,
  });
  const checklist = useIsMutating({ mutationKey: ["checklist-action", identity] });
  const reminders = useIsMutating({ mutationKey: ["reminder-action", identity] });
  const mutation = useMutation({
    mutationKey: ["bulk-action", identity],
    mutationFn: async (action: Action) => {
      if (action.type === "carry") return api.carry(action.source, day, action.ids);
      if (action.type === "save")
        return api.saveTemplate({
          name: action.name,
          items: entries.map(({ kind, name }) => ({ kind, name })),
        });
      if (action.type === "apply") return api.applyTemplate(action.id, day);
      return api.deleteTemplate(action.id);
    },
    onSuccess: async (result, action) => {
      const active = client.getQueryData<Session | null>(["session"]);
      if (active?.workspace.id !== session.workspace.id) return;
      if (action.type === "save") {
        setName("");
        setNotice("Template saved.");
      } else if (action.type === "delete") setNotice("Template deleted.");
      else if (result && "created" in result)
        setNotice(
          `${result.created} added · ${result.skipped} already present or previously copied.`,
        );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["templates", identity] }),
        client.invalidateQueries({ queryKey: ["entries", identity, day], exact: true }),
        client.invalidateQueries({ queryKey: ["insights", identity] }),
        client.invalidateQueries({ queryKey: ["progress", identity] }),
      ]);
    },
  });
  const disabled = !online || loading || mutation.isPending || checklist > 0 || reminders > 0;
  const candidates = (previous.data ?? []).filter(
    (entry) => entry.kind === "task" && !entry.completed,
  );
  return (
    <details
      className="feature-card planning-tools"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Daily planning tools</summary>
      {open && (
        <div className="planning-columns">
          <section aria-label="Carry unfinished tasks">
            <h2>Carry unfinished tasks</h2>
            <p className="muted text-sm">Copy into {day}. Your original lists stay unchanged.</p>
            <label htmlFor="carry-date">Carry source date</label>
            <Input
              id="carry-date"
              type="date"
              min={MIN_TRACKING_DAY}
              max={day > MIN_TRACKING_DAY ? shiftDay(day, -1) : day}
              value={source}
              disabled={disabled || day === MIN_TRACKING_DAY}
              onChange={(event) => {
                if (event.target.value) {
                  setSource(event.target.value);
                  setSelected([]);
                  setNotice("");
                }
              }}
            />
            {source >= day ? (
              <p className="muted text-sm">Choose an earlier source date.</p>
            ) : previous.isPending ? (
              <p role="status">
                {online ? "Loading earlier tasks…" : "Connect to load earlier tasks."}
              </p>
            ) : previous.isError ? (
              <p role="alert" className="error-message">
                Couldn't load earlier tasks.{" "}
                <Button variant="ghost" disabled={!online} onClick={() => void previous.refetch()}>
                  Retry earlier tasks
                </Button>
              </p>
            ) : candidates.length ? (
              <ul className="choice-list">
                {candidates.map((entry) => (
                  <li key={entry.id}>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={`Carry ${entry.name}`}
                        checked={selected.includes(entry.id)}
                        disabled={
                          disabled || (!selected.includes(entry.id) && selected.length >= 100)
                        }
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, entry.id]
                              : current.filter((id) => id !== entry.id),
                          )
                        }
                      />
                      {entry.name}
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted text-sm">No unfinished tasks on this date.</p>
            )}
            <Button
              disabled={
                disabled ||
                selected.length === 0 ||
                source >= day ||
                previous.isError ||
                previous.isFetching
              }
              onClick={() => mutation.mutate({ type: "carry", ids: selected, source })}
            >
              Copy selected tasks
            </Button>
          </section>
          <section aria-label="Daily templates">
            <h2>Daily templates</h2>
            <p className="muted text-sm">
              Save this day's task and meal names as a reusable routine. Applies as unfinished,
              without reminders.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) mutation.mutate({ type: "save", name: name.trim() });
              }}
            >
              <label htmlFor="template-name">Template name</label>
              <Input
                id="template-name"
                value={name}
                maxLength={80}
                required
                disabled={disabled}
                onChange={(event) => setName(event.target.value)}
              />
              <Button
                type="submit"
                disabled={
                  disabled ||
                  !name.trim() ||
                  entries.length === 0 ||
                  entries.length > 30 ||
                  templates.isPending ||
                  templates.isError
                }
              >
                Save day as template
              </Button>
              {entries.length > 30 && (
                <p className="muted text-sm">
                  Templates support up to 30 items. Choose a day with a smaller list.
                </p>
              )}
            </form>
            {templates.isError ? (
              <p role="alert" className="error-message">
                Couldn't load templates.{" "}
                <Button variant="ghost" disabled={!online} onClick={() => void templates.refetch()}>
                  Retry templates
                </Button>
              </p>
            ) : templates.isPending ? (
              <p role="status">{online ? "Loading templates…" : "Connect to load templates."}</p>
            ) : templates.data?.length ? (
              <ul className="template-list">
                {templates.data.map((template) => (
                  <li key={template.id}>
                    <strong>{template.name}</strong>
                    <small>{template.items.length} items</small>
                    <div className="feature-actions">
                      <Button
                        size="sm"
                        disabled={disabled}
                        aria-label={`Apply ${template.name}`}
                        onClick={() => mutation.mutate({ type: "apply", id: template.id })}
                      >
                        Apply
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        aria-label={`Delete template ${template.name}`}
                        onClick={() => mutation.mutate({ type: "delete", id: template.id })}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted text-sm">No saved templates yet.</p>
            )}
          </section>
          {notice && (
            <p role="status" className="planning-notice">
              {notice}
            </p>
          )}
          {mutation.isPending && <p role="status">Saving planning changes…</p>}
          {mutation.error && (
            <p role="alert" className="error-message">
              {mutation.error.message}
            </p>
          )}
        </div>
      )}
    </details>
  );
}
