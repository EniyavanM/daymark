export function remainingTime(deadline: number, now: number, duration: number): number {
  return Math.min(duration, Math.max(0, deadline - now));
}
export function timerLabel(milliseconds: number): string {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
