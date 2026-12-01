import { useMutation } from "@tanstack/react-query";
import type { Entry, EntryKind } from "@tracker/contracts";
import { Check, Leaf, ListTodo, Pencil, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { api } from "../../lib/api";

type Action =
  | { type: "create"; name: string }
  | { type: "update"; id: string; update: Partial<Pick<Entry, "name" | "completed">> }
  | { type: "delete"; id: string };
export type EntryChange = { entry: Entry } | { removedId: string };
export function Checklist({
  kind,
  entries: confirmedEntries,
  day,
  online,
  loading,
  onChange,
}: {
  kind: EntryKind;
  entries: Entry[];
  day: string;
  online: boolean;
  loading: boolean;
  onChange: (change: EntryChange) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const mutation = useMutation({
    mutationFn: async (action: Action) => {
      if (action.type === "create") return api.create(day, kind, action.name);
      if (action.type === "update") return api.update(action.id, action.update);
      return api.remove(action.id);
    },
    onSuccess: async (data, action) => {
      if (action.type === "create") setName("");
      if (action.type === "update") setEditing(null);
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
          { id: `pending-${kind}`, day, kind, name: pending.name, completed: false },
        ]
      : pending.type === "delete"
        ? confirmedEntries.filter((entry) => entry.id !== pending.id)
        : confirmedEntries.map((entry) =>
            entry.id === pending.id ? { ...entry, ...pending.update } : entry,
          );
  const disabled = !online || loading || mutation.isPending;
  function add(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) mutation.mutate({ type: "create", name: name.trim() });
  }
  const completed = entries.filter((entry) => entry.completed).length;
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
          ) : (
            entries.map((entry) => (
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
