import { z } from "zod";
import { TaskIdSchema } from "../shared/schemas";

export const RunAgentSchema = z.object({ id: TaskIdSchema });
