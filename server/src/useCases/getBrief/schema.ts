import { z } from "zod";
import { LocalDateSchema } from "../shared/schemas";

export const GetBriefSchema = z.object({
   /** Omitted: the newest brief. */
   date: LocalDateSchema.optional(),
});
