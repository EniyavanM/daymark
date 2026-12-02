import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
function preference(): Theme {
  try {
    const value = localStorage.getItem("daymark:theme");
    return value === "dark" || value === "light" ? value : "system";
  } catch {
    return "system";
  }
}
function apply(theme: Theme) {
  document.documentElement.dataset.theme =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
}
export function initializeTheme() {
  apply(preference());
}
export function ThemeControl() {
  const [theme, setTheme] = useState<Theme>(preference);
  useEffect(() => {
    apply(theme);
    try {
      localStorage.setItem("daymark:theme", theme);
    } catch {
      /* A blocked preference store should not prevent theme changes. */
    }
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => apply(theme);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme]);
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === "daymark:theme") setTheme(preference());
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);
  return (
    <div className="theme-control">
      <label htmlFor="colour-theme" className="sr-only">
        Colour theme
      </label>
      <select
        id="colour-theme"
        value={theme}
        onChange={(event) => {
          const value = event.target.value;
          if (value === "system" || value === "light" || value === "dark") setTheme(value);
        }}
      >
        <option value="system">System theme</option>
        <option value="light">Light theme</option>
        <option value="dark">Dark theme</option>
      </select>
    </div>
  );
}
