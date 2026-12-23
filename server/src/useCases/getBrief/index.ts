import type { Brief } from "../../entities/brief";
import type { BriefService } from "../../services/brief";
import { parseInput } from "../shared/parseInput";
import { InvalidGetBriefInputError } from "./errors";
import { GetBriefSchema } from "./schema";

export default class GetBriefUseCase {
   constructor(private readonly briefs: BriefService) {}

   async execute(input: unknown): Promise<Brief> {
      const { date } = parseInput(GetBriefSchema, input, InvalidGetBriefInputError);
      return this.briefs.get(date ?? null);
   }
}
