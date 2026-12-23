import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, readTheme, themeLabel, toggledTheme } from "../src/web/theme";

afterEach(() => vi.unstubAllGlobals());

describe("readTheme", () => {
   it("reads the stored theme", () => {
      vi.stubGlobal("localStorage", {
         getItem: (key: string) => (key === "worklog.theme" ? "dark" : null),
      });
      expect(readTheme()).toBe("dark");
   });

   it("falls back to system", () => {
      vi.stubGlobal("localStorage", { getItem: () => null });
      expect(readTheme()).toBe("system");
      vi.stubGlobal("localStorage", { getItem: () => "weird" });
      expect(readTheme()).toBe("system");
      vi.stubGlobal("localStorage", {
         getItem: () => {
            throw new Error("denied");
         },
      });
      expect(readTheme()).toBe("system");
   });
});

describe("applyTheme", () => {
   it("applies and clears the attribute", () => {
      const root = { dataset: {} as Record<string, string> };
      vi.stubGlobal("document", { documentElement: root });
      applyTheme("light");
      expect(root.dataset.theme).toBe("light");
      applyTheme("system");
      expect("theme" in root.dataset).toBe(false);
   });
});

describe("toggledTheme", () => {
   it("flips the shade on show", () => {
      expect(toggledTheme("system", "light")).toBe("dark");
      expect(toggledTheme("system", "dark")).toBe("light");
   });

   it("returns to system on reaching the OS shade", () => {
      expect(toggledTheme("dark", "light")).toBe("system");
      expect(toggledTheme("light", "dark")).toBe("system");
   });
});

describe("themeLabel", () => {
   it("names the shade, where it comes from and what a click does", () => {
      expect(themeLabel("system", "dark")).toBe(
         "Dark theme, following your system. Switch to light.",
      );
      expect(themeLabel("light", "dark")).toBe(
         "Light theme, chosen here. Switch to dark and follow your system.",
      );
   });
});
