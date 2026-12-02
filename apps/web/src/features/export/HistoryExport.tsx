import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MAX_TRACKING_DAY, MIN_TRACKING_DAY, rangeSchema, type Session } from "@tracker/contracts";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { api } from "../../lib/api";

export function HistoryExport({
  session,
  day,
  online,
}: {
  session: Session;
  day: string;
  online: boolean;
}) {
  const [start, setStart] = useState(`${day.slice(0, 7)}-01`),
    [end, setEnd] = useState(day),
    [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null),
    client = useQueryClient();
  useEffect(() => () => active.current?.abort(), []);
  const mutation = useMutation({
    mutationFn: async () => {
      const range = rangeSchema.safeParse({ start, end });
      if (!range.success) throw new Error("Choose an ordered date range of at most 366 days.");
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      const result = await api.exportHistory(start, end, controller.signal);
      controller.signal.throwIfAborted();
      if (client.getQueryData<Session | null>(["session"])?.workspace.id !== session.workspace.id)
        throw new Error("Your account changed. Export again from your current workspace.");
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `daymark-${start}-to-${end}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Downloaded ${result.rows} entries.`);
    },
  });
  return (
    <section className="feature-card" aria-label="Export history">
      <h2>Keep a copy of your progress.</h2>
      <p className="muted text-sm">
        Download task and food history as CSV. Up to 366 days and 10,000 entries per download.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setNotice("");
          mutation.mutate();
        }}
      >
        <div className="feature-date-range">
          <div>
            <label htmlFor="export-start">Export start date</label>
            <Input
              id="export-start"
              type="date"
              min={MIN_TRACKING_DAY}
              max={MAX_TRACKING_DAY}
              required
              value={start}
              disabled={mutation.isPending}
              onChange={(event) => setStart(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="export-end">Export end date</label>
            <Input
              id="export-end"
              type="date"
              min={MIN_TRACKING_DAY}
              max={MAX_TRACKING_DAY}
              required
              value={end}
              disabled={mutation.isPending}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
        </div>
        <Button type="submit" disabled={!online || mutation.isPending}>
          {mutation.isPending ? "Preparing CSV…" : "Download CSV"}
        </Button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {mutation.error && (
        <p role="alert" className="error-message">
          {mutation.error.message}
        </p>
      )}
    </section>
  );
}
