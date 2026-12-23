import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { actorKey, AgentColors } from "../shared/actors";
import { longDay, shortDate } from "../shared/format";
import { Agenda } from "./Agenda";
import { api } from "./api";
import { useLiveChanges } from "./live";
import { href, useRoute, type Route } from "./router";
import {
   applyTheme,
   darkQuery,
   readTheme,
   saveTheme,
   shadeOf,
   themeLabel,
   toggledTheme,
   type Shade,
} from "./theme";
import { useShortcuts } from "./shortcuts";
import { Agents } from "./views/Agents";
import { Briefs } from "./views/Briefs";
import { Days } from "./views/Days";
import { Tasks } from "./views/Tasks";
import { TaskPage } from "./views/TaskPage";
import { Today } from "./views/Today";

const SWITCH: { views: Route["view"][]; label: string; to: string }[] = [
   { views: ["today"], label: "Today", to: href.today },
   { views: ["briefs"], label: "Brief", to: href.briefs() },
   { views: ["tasks", "task"], label: "Tasks", to: href.tasks() },
   { views: ["days"], label: "Days", to: href.days() },
   { views: ["agents"], label: "Agents", to: href.agents },
];
const PAGES = SWITCH.map((item) => item.to);

export function App() {
   useLiveChanges();
   useShortcuts(PAGES, href.tasks());
   const route = useRoute();
   const today = useQuery({
      queryKey: ["today"],
      queryFn: api.today,
      refetchInterval: 60_000,
   });
   const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
   const agentColors = useMemo(
      () =>
         new Map(
            (agents.data ?? []).flatMap((agent) =>
               agent.color ? [[actorKey(agent), agent.color] as const] : [],
            ),
         ),
      [agents.data],
   );
   const masthead = useStickyHeight();

   return (
      <AgentColors.Provider value={agentColors}>
         <div className="shell">
            <header className="masthead" ref={masthead}>
               <p className="date">{today.data ? longDay(today.data.date) : "Worklog"}</p>
               <ThemeToggle />
               <nav className="seg" aria-label="Pages">
                  {SWITCH.map((item, index) => (
                     <a
                        key={item.label}
                        href={item.to}
                        title={`${item.label} (${index + 1})`}
                        aria-current={item.views.includes(route.view) ? "page" : undefined}
                     >
                        {item.label}
                     </a>
                  ))}
               </nav>
               {route.view !== "today" && today.data && <Agenda today={today.data} />}
            </header>
            {today.data && today.data.unsignedDays.length > 0 && (
               <p className="banner" role="alert">
                  {today.data.unsignedDays.map((date) => shortDate(date)).join(", ")}{" "}
                  {today.data.unsignedDays.length === 1 ? "is" : "are"} not signed off. Run{" "}
                  <code>/worklog night {formatDay(today.data.unsignedDays[0])}</code> in Claude to
                  review the Summary and close{" "}
                  {today.data.unsignedDays.length === 1 ? "it" : "them"}.
               </p>
            )}
            {today.isError && (
               <p className="banner" role="alert">
                  The worklog service is not answering: {today.error.message}
               </p>
            )}
            <main>
               {route.view === "today" && <Today />}
               {route.view === "briefs" && <Briefs date={route.date} />}
               {route.view === "tasks" && <Tasks layout={route.layout} />}
               {route.view === "task" && <TaskPage id={route.id} />}
               {route.view === "days" && <Days date={route.date} />}
               {route.view === "agents" && <Agents />}
            </main>
         </div>
      </AgentColors.Provider>
   );
}

function ThemeToggle() {
   const [theme, setTheme] = useState(readTheme);
   const system = useSystemShade();
   const target = shadeOf(theme, system) === "dark" ? "light" : "dark";
   const label = themeLabel(theme, system);
   const toggle = () => {
      const next = toggledTheme(theme, system);
      setTheme(next);
      saveTheme(next);
      applyTheme(next);
   };
   return (
      <button
         type="button"
         className="theme-toggle"
         aria-label={label}
         title={label}
         onClick={toggle}
      >
         {target === "dark" ? <MoonIcon /> : <SunIcon />}
      </button>
   );
}

function useSystemShade(): Shade {
   const query = useMemo(() => window.matchMedia(darkQuery), []);
   const [dark, setDark] = useState(query.matches);
   useEffect(() => {
      const onChange = () => setDark(query.matches);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
   }, [query]);
   return dark ? "dark" : "light";
}

function MoonIcon() {
   return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
         <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
      </svg>
   );
}

function SunIcon() {
   return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
         <circle cx="12" cy="12" r="4" />
         <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
   );
}

/** Publishes the sticky header's height as --masthead-height, for what sticks below it. */
function useStickyHeight() {
   const ref = useRef<HTMLElement>(null);
   useEffect(() => {
      const header = ref.current;
      if (!header) return;
      const observer = new ResizeObserver(() =>
         document.documentElement.style.setProperty(
            "--masthead-height",
            `${header.offsetHeight}px`,
         ),
      );
      observer.observe(header);
      return () => observer.disconnect();
   }, []);
   return ref;
}

/** "2026-11-02" → "02-11-2026", the night routine's argument. */
function formatDay(date: string): string {
   return date.split("-").reverse().join("-");
}
