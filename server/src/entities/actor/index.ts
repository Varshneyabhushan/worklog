export * from "./errors";

/** The engine that drives an agent; its type picks the agent's icon. */
export const AGENT_TYPES = ["claude", "codex"] as const;
export type AgentType = (typeof AGENT_TYPES)[number];

export const ACTOR_TYPES = ["user", "system", ...AGENT_TYPES] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/** Anyone who acts in the worklog: the user, a routine, or an agent. */
export interface Actor {
   type: ActorType;
   name: string;
}

export const SELF: Actor = { type: "user", name: "self" };
export const ROUTINE: Actor = { type: "system", name: "routine" };

/** Claude Code's palette for an agent's `color`. */
export const AGENT_COLORS = ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"];

/** An agent as its engine defines it, in the user's own agents folder. */
export interface Agent extends Actor {
   type: AgentType;
   description: string;
   color: string | null;
}

export function actor(type: ActorType, name: string): Actor {
   return { type, name };
}

export function isAgent(who: Actor): boolean {
   return (AGENT_TYPES as readonly string[]).includes(who.type);
}

export function sameActor(a: Actor, b: Actor): boolean {
   return a.type === b.type && a.name === b.name;
}
