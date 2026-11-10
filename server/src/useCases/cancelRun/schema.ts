import { z } from "zod";
import { ActorSchema, TaskIdSchema } from "../shared/schemas";

export const CancelRunSchema = z.object({ id: TaskIdSchema, by: ActorSchema });
