export * from "./errors";

export const UPDATE_AUTHORS = ["self", "routine"] as const;
export type UpdateAuthor = (typeof UPDATE_AUTHORS)[number];
/** An update counts towards the day's Summary; a comment is a note on the task that does not. */
export const UPDATE_KINDS = ["update", "comment"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

export interface UpdateProps {
   id: number;
   taskId: string;
   body: string;
   by: UpdateAuthor;
   at: Date;
   kind: UpdateKind;
}

export interface Update extends Readonly<UpdateProps> {}
export class Update {
   constructor(props: UpdateProps) {
      Object.assign(this, props);
   }
}
