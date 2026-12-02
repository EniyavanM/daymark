import { useIsMutating, useMutation } from "@tanstack/react-query";
import type { Entry, EntryKind } from "@tracker/contracts";
import { Check, Leaf, ListTodo, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { api } from "../../lib/api";
import { TaskReminder } from "./TaskReminder";

type Action =
  | { type: "create"; name: string }
  | {
      type: "update";
      id: string;
      update: Partial<Pick<Entry, "name" | "completed" | "reminderAt">>;
    }
  | { type: "delete"; id: string };
export type EntryChange = { entry: Entry } | { removedId: string };
export function Checklist({
  kind,
  identity,
  entries: confirmedEntries,
  day,
  online,
  loading,
  onChange,
}: {
  kind: EntryKind;
  identity: string;
  entries: Entry[];
  day: string;
  online: boolean;
  loading: boolean;
  onChange: (change: EntryChange) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [reminderEditor, setReminderEditor] = useState<{ id: string; time: string } | null>(null);
  const panelChanges = useIsMutating({ mutationKey: ["reminder-action", identity] });
  const bulkChanges = useIsMutating({ mutationKey: ["bulk-action", identity] });
  const mutation = useMutation({
    mutationKey: ["checklist-action", identity],
    mutationFn: async (action: Action) => {
      if (action.type === "create") return api.create(day, kind, action.name);
      if (action.type === "update") return api.update(action.id, action.update);
      return api.remove(action.id);
    },
    onSuccess: async (data, action) => {
      if (action.type === "create") setName("");
      if (action.type === "update") {
        if ("name" in action.update)
          setEditing((current) => (current === action.id ? null : current));
        if ("reminderAt" in action.update)
          setReminderEditor((current) => (current?.id === action.id ? null : current));
      }
      if (action.type === "delete") await onChange({ removedId: action.id });
      else if (data) await onChange({ entry: data });
    },
  });
  // Pending feedback stays local, so rollback cannot overwrite another checklist's save.
  const pending = mutation.isPending ? mutation.variables : undefined;
  const entries: Entry[] = !pending
    ? confirmedEntries
    : pending.type === "create"
      ? [
          ...confirmedEntries,
          {
            id: `pending-${kind}`,
            day,
            kind,
            name: pending.name,
            completed: false,
            reminderAt: null,
          },
        ]
      : pending.type === "delete"
        ? confirmedEntries.filter((entry) => entry.id !== pending.id)
        : confirmedEntries.map((entry) =>
            entry.id === pending.id ? { ...entry, ...pending.update } : entry,
          );
  const disabled = !online || loading || mutation.isPending || panelChanges > 0 || bulkChanges > 0;
  function add(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) mutation.mutate({ type: "create", name: name.trim() });
  }
  const completed = entries.filter((entry) => entry.completed).length;
  const query = search.trim().toLocaleLowerCase();
  const filtered = query !== "" || filter !== "all";
  const visibleEntries = entries.filter(
    (entry) =>
      entry.name.toLocaleLowerCase().includes(query) &&
      (filter === "all" || entry.completed === (filter === "done")),
  );
  return (
    <section className={`checklist ${kind}`} aria-label={kind === "task" ? "Tasks" : "Food"}>
      <header className="checklist-heading">
        <span className="checklist-icon">
          {kind === "task" ? <ListTodo size={19} /> : <Leaf size={19} />}
        </span>
        <div>
          <h2>{kind === "task" ? "Your tasks" : "Food & nourishment"}</h2>
          <p>
            {kind === "task"
              ? "A little focus goes a long way."
              : "Good food. A little more balance."}
          </p>
        </div>
        <span className="count-pill">
          {completed} / {entries.length} done
        </span>
      </header>
      <div className="checklist-controls">
        <Input
          type="search"
          aria-label={kind === "task" ? "Search tasks" : "Search food"}
          placeholder={kind === "task" ? "Search tasks…" : "Search food…"}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          disabled={loading}
          maxLength={200}
        />
        <fieldset className="checklist-filters">
          <legend className="sr-only">Completion filter</legend>
          {(
            [
              ["all", "All"],
              ["todo", "To do"],
              ["done", "Done"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              disabled={loading}
            >
              {label}
            </Button>
          ))}
          {filtered && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
            >
              Reset filters
            </Button>
          )}
        </fieldset>
      </div>
      {loading ? (
        <div className="loading-block" role="status">
          Loading your list…
        </div>
      ) : (
        <ul className="entry-list">
          {entries.length === 0 ? (
            <li className="empty-list">
              <strong>
                {kind === "task" ? "A fresh page for your plans." : "What's on your plate today?"}
              </strong>
              Add your first {kind} below.
            </li>
          ) : visibleEntries.length === 0 ? (
            <li className="empty-list">
              <strong>{kind === "task" ? "No matching tasks." : "No matching food."}</strong>
              Try another search or reset your filters.
            </li>
          ) : (
            visibleEntries.map((entry) => (
              <li className="entry-row" key={entry.id}>
                {editing === entry.id ? (
                  <form
                    className="entry-edit"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (editName.trim())
                        mutation.mutate({
                          type: "update",
                          id: entry.id,
                          update: { name: editName.trim() },
                        });
                    }}
                  >
                    <Input
                      aria-label={`Rename ${kind}`}
                      autoFocus
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      maxLength={200}
                      required
                      disabled={disabled}
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      size="icon"
                      aria-label="Save name"
                      disabled={disabled || !editName.trim()}
                    >
                      <Check />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Cancel rename"
                      onClick={() => setEditing(null)}
                      disabled={mutation.isPending}
                    >
                      <X />
                    </Button>
                  </form>
                ) : (
                  <>
                    <label className={`entry-label ${entry.completed ? "done" : ""}`}>
                      <input
                        type="checkbox"
                        checked={entry.completed}
                        disabled={disabled}
                        onChange={(event) =>
                          mutation.mutate({
                            type: "update",
                            id: entry.id,
                            update: { completed: event.target.checked },
                          })
                        }
                      />
                      <span>{entry.name}</span>
                    </label>
                    <div className="entry-actions">
                      <button
                        type="button"
                        aria-label={`Rename ${entry.name}`}
                        disabled={disabled}
                        onClick={() => {
                          setEditing(entry.id);
                          setEditName(entry.name);
                          mutation.reset();
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${entry.name}`}
                        disabled={disabled}
                        onClick={() => mutation.mutate({ type: "delete", id: entry.id })}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    {kind === "task" && (
                      <TaskReminder
                        entry={entry}
                        disabled={disabled}
                        editing={reminderEditor?.id === entry.id}
                        time={reminderEditor?.id === entry.id ? reminderEditor.time : ""}
                        onEdit={(time) =>
                          setReminderEditor(time === null ? null : { id: entry.id, time })
                        }
                        onSave={(reminderAt) =>
                          mutation.mutate({ type: "update", id: entry.id, update: { reminderAt } })
                        }
                      />
                    )}
                  </>
                )}
              </li>
            ))
          )}
        </ul>
      )}
      <form className="entry-add" onSubmit={add}>
        <Input
          aria-label={`New ${kind}`}
          placeholder={kind === "task" ? "Add something to do…" : "Add a meal or food…"}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          required
          disabled={disabled}
        />
        <Button
          type="submit"
          aria-label={`Add ${kind}`}
          variant={kind === "food" ? "secondary" : "default"}
          disabled={disabled || !name.trim()}
        >
          <Plus />
        </Button>
      </form>
      {filtered && <p className="checklist-hint">New items may be hidden by your filters.</p>}
      {mutation.isPending && (
        <p className="muted text-sm" role="status">
          Saving…
        </p>
      )}
      {mutation.error && (
        <p className="error-message" role="alert">
          {mutation.error.message}
        </p>
      )}
    </section>
  );
}
