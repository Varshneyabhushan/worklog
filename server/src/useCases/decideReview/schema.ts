import { z } from "zod";
import { TaskIdSchema } from "../shared/schemas";

export const DecideReviewSchema = z.object({
   id: TaskIdSchema,
   /** reply: the comment goes to the agent of the last run, which takes the task back. */
   decision: z.enum(["done", "picked", "reply"]),
   comment: z.string().optional(),
});
