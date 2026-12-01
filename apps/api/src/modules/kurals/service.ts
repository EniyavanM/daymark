import { dateSchema, kuralSchema } from "@tracker/contracts";
import { z } from "zod";
import data from "./data.json" with { type: "json" };

const kurals = z.array(kuralSchema).length(1330).parse(data);
export function dailyKural(day: string) {
  const ordinal = Math.floor(new Date(`${dateSchema.parse(day)}T00:00:00Z`).getTime() / 86400000);
  const index = ((ordinal % kurals.length) + kurals.length) % kurals.length;
  const kural = kurals[index];
  if (!kural) throw new Error("Daily couplet is unavailable");
  return kural;
}
