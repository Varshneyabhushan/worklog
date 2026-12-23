import type { Brief } from "../../entities/brief";
import type { BriefService } from "../../services/brief";
import { localDateOf } from "../../utils/dates";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { InvalidSaveBriefInputError } from "./errors";
import { SaveBriefSchema } from "./schema";

export default class SaveBriefUseCase {
   constructor(
      private readonly briefs: BriefService,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Brief> {
      const { date, since, sections } = parseInput(
         SaveBriefSchema,
         input,
         InvalidSaveBriefInputError,
      );
      const now = this.ctx.clock.now();
      const brief = this.briefs.save(
         date ?? localDateOf(now, this.ctx.timeZone),
         since,
         sections,
         now,
      );
      this.ctx.changes.publish({ kind: "brief", id: brief.date });
      return brief;
   }
}
