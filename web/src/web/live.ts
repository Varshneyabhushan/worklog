import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

interface Change {
   kind: string;
   id: string | null;
}

/** The query a change makes stale, or null when it may touch anything on screen. */
export function invalidationFor(change: Change): readonly unknown[] | null {
   return change.kind === "run" ? ["run", change.id] : null;
}

/** Refetches whatever is on screen when the service reports a change, whoever made it. */
export function useLiveChanges(): void {
   const queries = useQueryClient();
   useEffect(() => {
      const events = new EventSource("/events");
      events.addEventListener("change", (event) => {
         const queryKey = invalidationFor(
            JSON.parse((event as MessageEvent<string>).data) as Change,
         );
         void queries.invalidateQueries(queryKey ? { queryKey } : undefined);
      });
      return () => events.close();
   }, [queries]);
}
