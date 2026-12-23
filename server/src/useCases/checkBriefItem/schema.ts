import { z } from "zod";
import { LocalDateSchema } from "../shared/schemas";

export const CheckBriefItemSchema = z.object({
   date: LocalDateSchema,
   itemId: z.string(),
   checked: z.boolean(),
});
