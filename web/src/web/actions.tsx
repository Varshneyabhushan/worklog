import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { errorText } from "./api";

interface Notice {
   text: string;
   isError: boolean;
   action?: { label: string; run: () => void };
}

const NoticeContext = createContext<(notice: Notice) => void>(() => {});

export function NoticeProvider({ children }: { children: ReactNode }) {
   const [notice, setNotice] = useState<Notice | null>(null);
   const show = useCallback((next: Notice) => {
      setNotice(next);
      window.setTimeout(
         () => setNotice((current) => (current === next ? null : current)),
         next.action ? 8000 : 5000,
      );
   }, []);
   return (
      <NoticeContext.Provider value={show}>
         {children}
         <div className="notice-area" role="status" aria-live="polite">
            {notice && (
               <div className={`notice${notice.isError ? " error" : ""}`}>
                  {notice.text}
                  {notice.action && (
                     <button
                        type="button"
                        onClick={() => {
                           setNotice(null);
                           notice.action?.run();
                        }}
                     >
                        {notice.action.label}
                     </button>
                  )}
               </div>
            )}
         </div>
      </NoticeContext.Provider>
   );
}

export function useNotice() {
   return useContext(NoticeContext);
}

/** Runs a change against the service, reports a refusal, and refreshes every view. */
export function useAction() {
   const show = useContext(NoticeContext);
   const queries = useQueryClient();
   const run = useCallback(
      async (
         change: () => Promise<unknown>,
         done?: string,
         undo?: () => Promise<unknown>,
      ): Promise<boolean> => {
         try {
            await change();
            if (done) {
               show({
                  text: done,
                  isError: false,
                  action: undo && { label: "Undo", run: () => void run(undo, "Undone") },
               });
            }
            return true;
         } catch (err) {
            show({ text: errorText(err), isError: true });
            return false;
         } finally {
            void queries.invalidateQueries();
         }
      },
      [show, queries],
   );
   return run;
}
