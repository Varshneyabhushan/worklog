import { useEffect } from "react";

/** Number keys open the masthead's pages in order; "/" opens the task search. */
export function shortcutFor(key: string, pages: string[]): string | null {
   if (key === "/") return "search";
   const index = Number(key) - 1;
   return Number.isInteger(index) && index >= 0 && index < pages.length ? pages[index] : null;
}

function isTyping(target: EventTarget | null): boolean {
   return (
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
   );
}

export function useShortcuts(pages: string[], tasksHref: string) {
   useEffect(() => {
      const onKey = (event: KeyboardEvent) => {
         if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
         if (document.querySelector("dialog[open]")) return;
         const hit = shortcutFor(event.key, pages);
         if (hit === null) return;
         event.preventDefault();
         if (hit !== "search") {
            location.hash = hit;
            return;
         }
         if (!location.hash.startsWith("#/tasks")) location.hash = tasksHref;
         requestAnimationFrame(() =>
            document.querySelector<HTMLInputElement>(".tasks-filters input[type=search]")?.focus(),
         );
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
   }, [pages, tasksHref]);
}
