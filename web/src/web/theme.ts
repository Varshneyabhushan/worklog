export type ThemeChoice = "system" | "light" | "dark";
export type Shade = "light" | "dark";

// index.html reads the same key before first paint.
const THEME_KEY = "worklog.theme";

export const darkQuery = "(prefers-color-scheme: dark)";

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
      if (choice === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, choice);
   } catch {}
}

export function applyTheme(choice: ThemeChoice): void {
   const { dataset } = document.documentElement;
   if (choice === "system") delete dataset.theme;
   else dataset.theme = choice;
}

export function shadeOf(choice: ThemeChoice, system: Shade): Shade {
   return choice === "system" ? system : choice;
}

/** Flips the shown shade; landing on the OS's own shade goes back to following the OS. */
export function toggledTheme(choice: ThemeChoice, system: Shade): ThemeChoice {
   const next = shadeOf(choice, system) === "dark" ? "light" : "dark";
   return next === system ? "system" : next;
}

export function themeLabel(choice: ThemeChoice, system: Shade): string {
   const shade = shadeOf(choice, system);
   const source = choice === "system" ? "following your system" : "chosen here";
   const target = shade === "dark" ? "light" : "dark";
   const follows = toggledTheme(choice, system) === "system" ? " and follow your system" : "";
   return `${capitalize(shade)} theme, ${source}. Switch to ${target}${follows}.`;
}

function capitalize(word: string): string {
   return word[0].toUpperCase() + word.slice(1);
}
