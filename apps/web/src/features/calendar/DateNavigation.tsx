import { MAX_TRACKING_DAY, MIN_TRACKING_DAY, shiftDay } from "@tracker/contracts";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "react-day-picker/style.css";

export function DateNavigation({
  day,
  today,
  onSelect,
}: {
  day: string;
  today: string;
  onSelect: (day: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  const [year, month, date] = day.split("-").map(Number);
  const selected = new Date(year ?? 2026, (month ?? 1) - 1, date ?? 1, 12);
  return (
    <div className="date-picker-group">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous day"
        disabled={day <= MIN_TRACKING_DAY}
        onClick={() => onSelect(shiftDay(day, -1))}
      >
        <ChevronLeft />
      </Button>
      <Input
        type="date"
        aria-label="Selected date"
        value={day}
        min={MIN_TRACKING_DAY}
        max={MAX_TRACKING_DAY}
        onChange={(event) => onSelect(event.target.value)}
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next day"
        disabled={day >= MAX_TRACKING_DAY}
        onClick={() => onSelect(shiftDay(day, 1))}
      >
        <ChevronRight />
      </Button>
      <div className="calendar-wrap" ref={wrapper}>
        <Button
          variant="outline"
          size="icon"
          aria-label="Open calendar"
          aria-expanded={open}
          aria-controls="date-calendar"
          onClick={() => setOpen(!open)}
        >
          <CalendarDays />
        </Button>
        {open && (
          <div className="calendar-popover" id="date-calendar">
            <DayPicker
              disabled={[{ before: new Date(1900, 0, 1) }, { after: new Date(2100, 11, 31) }]}
              autoFocus
              mode="single"
              selected={selected}
              defaultMonth={selected}
              onSelect={(value) => {
                if (value) {
                  const picked = `${value.getFullYear().toString().padStart(4, "0")}-${(value.getMonth() + 1).toString().padStart(2, "0")}-${value.getDate().toString().padStart(2, "0")}`;
                  onSelect(picked);
                  setOpen(false);
                }
              }}
              footer={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onSelect(today);
                    setOpen(false);
                  }}
                >
                  Back to today
                </Button>
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
