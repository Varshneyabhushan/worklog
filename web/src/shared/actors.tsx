import { createContext, useContext, type CSSProperties } from "react";
import type { Actor, ActorType } from "./types";

export const ACTOR_ICONS: Record<ActorType, string> = {
   user: "●",
   system: "⚙",
   claude: "✳",
   codex: "❯",
};

export const isSelf = (who: Actor) => who.type === "user";

/** `self` or `type/name`, as the service accepts an assignee. */
export const actorKey = (who: Actor) => (isSelf(who) ? "self" : `${who.type}/${who.name}`);

export const actorLabel = (who: Actor) => (isSelf(who) ? "you" : who.name);

export const AgentColors = createContext<ReadonlyMap<string, string>>(new Map());

export function ActorBadge({ who, color }: { who: Actor; color?: string | null }) {
   const colors = useContext(AgentColors);
   const tint = color ?? colors.get(actorKey(who));
   return (
      <span
         className={`pill actor ${who.type}`}
         style={tint ? ({ "--agent": tint } as CSSProperties) : undefined}
         title={isSelf(who) ? "you" : `${who.type} · ${who.name}`}
      >
         <span aria-hidden="true">{ACTOR_ICONS[who.type]}</span> {actorLabel(who)}
      </span>
   );
}
