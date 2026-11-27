import { z } from "zod";
import { SELF } from "../../entities/actor";
import {
   ActorRefSchema,
   ActorSchema,
   ClearableTextSchema,
   LinksSchema,
   LocalDateSchema,
   NewTaskIdSchema,
   PrioritySchema,
   TagsSchema,
   TaskIdSchema,
} from "../shared/schemas";

export const CreateTaskSchema = z.object({
   /** Omitted: the Linear ticket's id when free, else the next W- number. */
   id: NewTaskIdSchema.optional(),
   title: z.string(),
   description: z.string(),
   status: z.enum(["backlog", "picked"]).default("backlog"),
   priority: PrioritySchema.default("normal"),
   due: LocalDateSchema.nullable().default(null),
   blockedOn: ClearableTextSchema.default(null),
   tags: TagsSchema.default([]),
   parentId: TaskIdSchema.nullable().default(null),
   links: LinksSchema.default([]),
   assignee: ActorRefSchema.default(SELF),
   /** Omitted: taken from a ticket or PR link. Null: none. */
   sourceKey: ClearableTextSchema.optional(),
   importedFrom: ClearableTextSchema.default(null),
   by: ActorSchema,
});
