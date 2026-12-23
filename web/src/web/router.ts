import { useEffect, useState } from "react";

export type TaskLayout = "board" | "list";

export type Route =
   | { view: "today" }
   | { view: "briefs"; date: string | null }
   | { view: "tasks"; layout: TaskLayout | null }
   | { view: "task"; id: string }
   | { view: "days"; date: string | null }
   | { view: "agents" };

export function parseRoute(hash: string): Route {
   const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
   const [view, param] = path.split("/");
   if (view === "board" || view === "list") return { view: "tasks", layout: view };
   if (view === "tasks" && param) return { view: "task", id: decodeURIComponent(param) };
   if (view === "tasks") {
      const layout = new URLSearchParams(query).get("view");
      return { view: "tasks", layout: layout === "board" || layout === "list" ? layout : null };
   }
   if (view === "briefs") return { view: "briefs", date: param ?? null };
   if (view === "days") return { view: "days", date: param ?? null };
   if (view === "agents") return { view: "agents" };
   return { view: "today" };
}

export const href = {
   today: "#/",
   briefs: (date?: string) => (date ? `#/briefs/${date}` : "#/briefs"),
   tasks: (layout?: TaskLayout) => (layout ? `#/tasks?view=${layout}` : "#/tasks"),
   task: (id: string) => `#/tasks/${id}`,
   days: (date?: string) => (date ? `#/days/${date}` : "#/days"),
   agents: "#/agents",
};

export function useRoute(): Route {
   const [route, setRoute] = useState(() => parseRoute(location.hash));
   useEffect(() => {
      const onChange = () => setRoute(parseRoute(location.hash));
      window.addEventListener("hashchange", onChange);
      return () => window.removeEventListener("hashchange", onChange);
   }, []);
   return route;
}
