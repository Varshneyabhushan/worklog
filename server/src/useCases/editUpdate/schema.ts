import { z } from "zod";
import { UPDATE_KINDS } from "../../entities/update";
import { ActorSchema } from "../shared/schemas";

export const EditUpdateSchema = z
   .object({
      id: z.number().int().positive(),
      body: z.string().optional(),
      kind: z.enum(UPDATE_KINDS).optional(),
      by: ActorSchema,
   })
   .refine((input) => input.body !== undefined || input.kind !== undefined, {
      error: "give a body, a kind, or both",
   });
