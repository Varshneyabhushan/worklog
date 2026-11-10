import type { LiveRun } from "../../entities/run";
import type LiveRuns from "../../integrations/LiveRuns";
import type { TaskService } from "../../services/task";
import { parseInput } from "../shared/parseInput";
import { InvalidGetLiveRunInputError } from "./errors";
import { GetLiveRunSchema } from "./schema";

export default class GetLiveRunUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly live: LiveRuns,
   ) {}

   async execute(input: unknown): Promise<LiveRun | null> {
      const { id } = parseInput(GetLiveRunSchema, input, InvalidGetLiveRunInputError);
      this.tasks.get(id);
      return this.live.get(id);
   }
}
