export type ThemeChoice = "system" | "light" | "dark";

// index.html reads the same key before first paint.
const THEME_KEY = "worklog.theme";

export function readTheme(): ThemeChoice {
   try {
      const stored = localStorage.getItem(THEME_KEY);
      return stored === "light" || stored === "dark" ? stored : "system";
   } catch {
      return "system";
   }
}

export function saveTheme(choice: ThemeChoice): void {
   try {
      localStorage.setItem(THEME_KEY, choice);
   } catch {}
}

export function applyTheme(choice: ThemeChoice): void {
   const { dataset } = document.documentElement;
   if (choice === "system") delete dataset.theme;
   else dataset.theme = choice;
}
