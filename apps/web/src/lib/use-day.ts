import { dateSchema, rolloverDay, todayInZone } from "@tracker/contracts";
import { useCallback, useEffect, useRef, useState } from "react";

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}
export function useDay(zone: string) {
  const [today, setToday] = useState(() => todayInZone(zone));
  const lastToday = useRef(today);
  const [day, setDay] = useState(() => {
    const parsed = dateSchema.safeParse(new URL(window.location.href).searchParams.get("date"));
    return parsed.success ? parsed.data : lastToday.current;
  });
  const selectDay = useCallback((value: string) => {
    if (dateSchema.safeParse(value).success) setDay(value);
  }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("date", day);
    window.history.replaceState(null, "", url);
  }, [day]);
  useEffect(() => {
    const update = () => {
      const today = todayInZone(zone);
      const previousToday = lastToday.current;
      setDay((selected) => rolloverDay(selected, previousToday, today));
      lastToday.current = today;
      setToday(today);
    };
    update();
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [zone]);
  return { day, selectDay, today };
}
