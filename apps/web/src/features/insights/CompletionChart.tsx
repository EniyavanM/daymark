import type { Insight } from "@tracker/contracts";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function CompletionChart({ data }: { data: Insight[] }) {
  const points = data.map((item) => ({
    label: new Date(`${item.day}T12:00:00Z`).toLocaleDateString("en", {
      weekday: "short",
      timeZone: "UTC",
    }),
    Tasks: item.task.completed,
    Food: item.food.completed,
  }));
  const task = data.reduce(
    (counts, day) => ({
      completed: counts.completed + day.task.completed,
      total: counts.total + day.task.total,
    }),
    { completed: 0, total: 0 },
  );
  const food = data.reduce(
    (counts, day) => ({
      completed: counts.completed + day.food.completed,
      total: counts.total + day.food.total,
    }),
    { completed: 0, total: 0 },
  );
  return (
    <>
      <div className="chart-frame" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} barGap={4} margin={{ top: 6, right: 4, left: -30, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#eeeaf4" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#9b91aa", fontSize: 12 }}
              dy={8}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#aaa1b5", fontSize: 11 }}
              domain={[0, (max: number) => Math.max(3, max)]}
            />
            <Tooltip
              cursor={{ fill: "#f7f5fb" }}
              contentStyle={{
                borderRadius: 10,
                border: "1px solid var(--chart-border, #eae5f2)",
                background: "var(--chart-surface, #fff)",
                color: "var(--chart-text, #282537)",
                fontSize: 13,
              }}
            />
            <Bar
              dataKey="Tasks"
              fill="#a08dce"
              radius={[4, 4, 0, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
            <Bar
              dataKey="Food"
              fill="#91b8a3"
              radius={[4, 4, 0, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="chart-summary">
        <p>
          Tasks: {task.completed} of {task.total} completed this week
        </p>
        <p>
          Food: {food.completed} of {food.total} completed this week
        </p>
      </div>
      {task.total + food.total === 0 && (
        <p className="muted text-sm mt-3 mb-0">No entries yet. Your progress will appear here.</p>
      )}
      <details className="text-xs text-muted-foreground mt-3">
        <summary>Daily counts</summary>
        <table className="w-full mt-3 text-left">
          <caption className="sr-only">Daily completed and total entries</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Tasks</th>
              <th scope="col">Food</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item) => (
              <tr key={item.day}>
                <th scope="row" className="font-normal py-1">
                  {item.day}
                </th>
                <td>
                  {item.task.completed} of {item.task.total}
                </td>
                <td>
                  {item.food.completed} of {item.food.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
