import { z } from "zod";
import {
   LinksSchema,
   NewTaskIdSchema,
   PrioritySchema,
   TagsSchema,
   authorSchema,
} from "../shared/schemas";

export const UpsertTaskFromSourceSchema = z.object({
   sourceKey: z.string(),
   /** Used only when the task is created. */
   id: NewTaskIdSchema.optional(),
   title: z.string(),
   description: z.string(),
   links: LinksSchema.default([]),
   tags: TagsSchema.default([]),
   priority: PrioritySchema.default("normal"),
   status: z.enum(["backlog", "picked"]).default("backlog"),
   by: authorSchema("routine"),
});
