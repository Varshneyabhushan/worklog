import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { localTime, longDay, shortDate } from "../../shared/format";
import { Markdown } from "../../shared/markdown";
import type { Brief, BriefItem } from "../../shared/types";
import { api, errorText } from "../api";
import { LEVEL_LABELS, layOut, numberRepeats, withCheck } from "../briefLayout";
import { href } from "../router";

export function Briefs({ date }: { date: string | null }) {
   const briefs = useQuery({ queryKey: ["briefs"], queryFn: api.briefs });
   const list = briefs.data ?? [];
   const selected = date ?? list[0]?.date ?? null;

   return (
      <div className="days">
         <nav className="day-list" aria-label="Briefs">
            {list.map((brief) => {
               const { checked, checkable } = layOut(brief).progress;
               return (
                  <a
                     key={brief.date}
                     href={href.briefs(brief.date)}
                     aria-current={brief.date === selected ? "page" : undefined}
                  >
                     <span>{shortDate(brief.date)}</span>
                     {checkable > 0 && (
                        <span className="muted small">
                           {checked}/{checkable}
                        </span>
                     )}
                  </a>
               );
            })}
         </nav>
         {selected ? (
            <BriefPage date={selected} />
         ) : (
            <p className="muted">
               {briefs.isPending
                  ? "Loading briefs…"
                  : "No brief yet. The morning routine writes one each day."}
            </p>
         )}
      </div>
   );
}

function BriefPage({ date }: { date: string }) {
   const queries = useQueryClient();
   const key = ["brief", date];
   const query = useQuery({ queryKey: key, queryFn: () => api.brief(date) });
   const today = useQuery({ queryKey: ["today"], queryFn: api.today });
   const check = useMutation({
      mutationFn: ({ itemId, checked }: { itemId: string; checked: boolean }) =>
         api.checkBriefItem(date, itemId, checked),
      onMutate: async ({ itemId, checked }) => {
         await queries.cancelQueries({ queryKey: key });
         const before = queries.getQueryData<Brief>(key);
         if (before) {
            queries.setQueryData(key, withCheck(before, itemId, checked, new Date().toISOString()));
         }
         return { before };
      },
      onError: (_err, _vars, context) => queries.setQueryData(key, context?.before),
      onSettled: () => {
         void queries.invalidateQueries({ queryKey: key });
         void queries.invalidateQueries({ queryKey: ["briefs"] });
      },
   });

   if (query.isPending) return <p className="muted">Loading the brief…</p>;
   if (query.isError) return <p className="muted">{errorText(query.error)}</p>;
   const brief = query.data;
   const { needsYou, sections, progress } = layOut(brief);
   const urgentLeft = needsYou.filter(({ item }) => !(item.id in brief.checks)).length;
   const toggle = (itemId: string, checked: boolean) => check.mutate({ itemId, checked });

   return (
      <article className="brief">
         <header className="brief-head">
            <h1>Morning brief</h1>
            <p className="muted">
               {longDay(brief.date)}
               {brief.since && ` · since ${shortDate(brief.since)}`} · written{" "}
               {localTime(brief.savedAt)}
               {today.data && today.data.date !== brief.date && (
                  <span className="pill wait">not today's</span>
               )}
            </p>
            {progress.checkable > 0 && (
               <div className="brief-progress">
                  <progress value={progress.checked} max={progress.checkable} />
                  <span>
                     {progress.checked} of {progress.checkable} ticked
                  </span>
               </div>
            )}
         </header>

         {check.isError && (
            <p className="banner" role="alert">
               That tick was not saved: {check.error.message}
            </p>
         )}

         {needsYou.length > 0 && (
            <section
               className={`needs-you${urgentLeft === 0 ? " clear" : ""}`}
               aria-labelledby="needs-you"
            >
               <h2 id="needs-you">
                  Needs you first
                  <span className="count">
                     {urgentLeft === 0 ? "all ticked" : `${urgentLeft} left`}
                  </span>
               </h2>
               <ul>
                  {needsYou.map(({ item, section }) => (
                     <Item
                        key={item.id}
                        item={item}
                        context={section}
                        checkedAt={brief.checks[item.id]}
                        onToggle={toggle}
                     />
                  ))}
               </ul>
            </section>
         )}

         {sections.map(({ section, items, movedUp }) => (
            <section key={section.id} className="brief-section" aria-labelledby={`s-${section.id}`}>
               <h2 id={`s-${section.id}`}>{section.title}</h2>
               {items.length > 0 ? (
                  <ul>
                     {items.map((item) => (
                        <Item
                           key={item.id}
                           item={item}
                           checkedAt={brief.checks[item.id]}
                           onToggle={toggle}
                        />
                     ))}
                  </ul>
               ) : (
                  <p className="muted small">
                     {movedUp > 0 ? "Everything here is in Needs you first." : "Nothing."}
                  </p>
               )}
            </section>
         ))}

         <p className="muted small brief-foot">
            Tick what you have done, then tell Claude in the chat. A tick changes no task or ticket.
         </p>
      </article>
   );
}

function Item({
   item,
   context,
   checkedAt,
   onToggle,
}: {
   item: BriefItem;
   context?: string;
   checkedAt: string | undefined;
   onToggle: (itemId: string, checked: boolean) => void;
}) {
   const checked = checkedAt !== undefined;
   const inputId = `brief-${item.id}`;
   const text = <Markdown inline text={item.text} />;

   return (
      <li className={`brief-item ${item.level}${checked ? " checked" : ""}`}>
         {item.checkable ? (
            <input
               type="checkbox"
               id={inputId}
               checked={checked}
               onChange={(event) => onToggle(item.id, event.target.checked)}
            />
         ) : (
            <span className="brief-bullet" aria-hidden="true" />
         )}
         <div className="brief-body">
            <div className="brief-line">
               <span className={`pill level ${item.level}`}>{LEVEL_LABELS[item.level]}</span>
               {context && <span className="muted small">{context}</span>}
               {item.checkable ? <label htmlFor={inputId}>{text}</label> : text}
            </div>
            {item.detail && <Markdown className="brief-detail" text={item.detail} />}
            {(item.links.length > 0 || item.taskId) && (
               <div className="brief-links">
                  {numberRepeats(item.links.map((link) => link.label)).map((label, index) => (
                     <a
                        key={item.links[index].url}
                        href={item.links[index].url}
                        target="_blank"
                        rel="noreferrer"
                     >
                        {label} ↗
                     </a>
                  ))}
                  {item.taskId && <a href={href.task(item.taskId)}>{item.taskId}</a>}
               </div>
            )}
            {checked && <span className="visually-hidden">ticked {localTime(checkedAt)}</span>}
         </div>
      </li>
   );
}
