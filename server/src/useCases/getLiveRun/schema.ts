import { z } from "zod";
import { TaskIdSchema } from "../shared/schemas";

export const GetLiveRunSchema = z.object({ id: TaskIdSchema });
