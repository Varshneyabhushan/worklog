import type { Brief } from "../../entities/brief";
import type { BriefService } from "../../services/brief";
import { parseInput } from "../shared/parseInput";
import { InvalidListBriefsInputError } from "./errors";
import { ListBriefsSchema } from "./schema";

export default class ListBriefsUseCase {
   constructor(private readonly briefs: BriefService) {}

   async execute(input: unknown = {}): Promise<Brief[]> {
      parseInput(ListBriefsSchema, input, InvalidListBriefsInputError);
      return this.briefs.list();
   }
}
