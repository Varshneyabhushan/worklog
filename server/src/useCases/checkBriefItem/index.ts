import type { Brief } from "../../entities/brief";
import type { BriefService } from "../../services/brief";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { InvalidCheckBriefItemInputError } from "./errors";
import { CheckBriefItemSchema } from "./schema";

export default class CheckBriefItemUseCase {
   constructor(
      private readonly briefs: BriefService,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Brief> {
      const { date, itemId, checked } = parseInput(
         CheckBriefItemSchema,
         input,
         InvalidCheckBriefItemInputError,
      );
      const brief = this.briefs.setChecked(date, itemId, checked, this.ctx.clock.now());
      this.ctx.changes.publish({ kind: "brief", id: date });
      return brief;
   }
}
