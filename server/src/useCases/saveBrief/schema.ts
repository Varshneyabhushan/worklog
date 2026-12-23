import { z } from "zod";
import { BRIEF_LEVELS } from "../../entities/brief";
import { ClearableTextSchema, LocalDateSchema, TaskIdSchema } from "../shared/schemas";

const BriefItemSchema = z
   .object({
      id: z.string(),
      level: z.enum(BRIEF_LEVELS),
      text: z.string(),
      detail: ClearableTextSchema.default(null),
      links: z.array(z.object({ label: z.string().trim().min(1), url: z.string() })).default([]),
      taskId: TaskIdSchema.nullable().default(null),
      /** Omitted: urgent and todo items get a checkbox. */
      checkable: z.boolean().optional(),
   })
   .transform(({ checkable, ...item }) => ({
      ...item,
      checkable: checkable ?? (item.level === "urgent" || item.level === "todo"),
   }));

export const SaveBriefSchema = z.object({
   /** Omitted: today. */
   date: LocalDateSchema.optional(),
   since: LocalDateSchema.nullable().default(null),
   sections: z.array(
      z.object({ id: z.string(), title: z.string(), items: z.array(BriefItemSchema) }),
   ),
});
