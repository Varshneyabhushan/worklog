import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme, readTheme } from "../src/web/theme";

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
