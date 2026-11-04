import { z } from "zod";
import { UPDATE_KINDS } from "../../entities/update";
import { ActorSchema, TaskIdSchema } from "../shared/schemas";

export const AddUpdateSchema = z.object({
   taskId: TaskIdSchema,
   body: z.string(),
   kind: z.enum(UPDATE_KINDS).default("update"),
   by: ActorSchema,
});
