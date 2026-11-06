import type { Actor } from "../actor";

export * from "./errors";

/** An update counts towards the day's Summary; a comment is a note on the task that does not. */
export const UPDATE_KINDS = ["update", "comment"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

export interface UpdateProps {
   id: number;
   taskId: string;
   body: string;
   by: Actor;
   at: Date;
   kind: UpdateKind;
}

export interface Update extends Readonly<UpdateProps> {}
export class Update {
   constructor(props: UpdateProps) {
      Object.assign(this, props);
   }
}

const MENTION = /(?<![\w@./-])@((?:[a-z]+\/)?[A-Za-z0-9][A-Za-z0-9_.-]*)/g;

/** The `@name` and `@type/name` mentions in a body, in order, without trailing full stops. */
export function mentionsIn(body: string): string[] {
   return [...body.matchAll(MENTION)].map((match) => match[1].replace(/\.+$/, ""));
}
