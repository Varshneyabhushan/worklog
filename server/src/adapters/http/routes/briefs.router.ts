import { Router } from "express";
import type { Logger } from "pino";
import type CheckBriefItemUseCase from "../../../useCases/checkBriefItem";
import type GetBriefUseCase from "../../../useCases/getBrief";
import type ListBriefsUseCase from "../../../useCases/listBriefs";
import { body, handle } from "../handle";

export interface BriefsRouterDependencies {
   listBriefs: ListBriefsUseCase;
   getBrief: GetBriefUseCase;
   checkBriefItem: CheckBriefItemUseCase;
}

export function createBriefsRouter(deps: BriefsRouterDependencies, logger: Logger): Router {
   const router = Router();

   /** GET /api/briefs · 200 */
   router.get(
      "/",
      handle(logger, "GET /briefs", 200, () => deps.listBriefs.execute()),
   );

   /** GET /api/briefs/:date · 200 · 400 · 404 */
   router.get(
      "/:date",
      handle(logger, "GET /briefs/:date", 200, (req) =>
         deps.getBrief.execute({ date: req.params.date }),
      ),
   );

   /** PUT /api/briefs/:date/items/:itemId/check · 200 · 400 · 404 */
   router.put(
      "/:date/items/:itemId/check",
      handle(logger, "PUT /briefs/:date/items/:itemId/check", 200, (req) =>
         deps.checkBriefItem.execute({
            ...body(req),
            date: req.params.date,
            itemId: req.params.itemId,
         }),
      ),
   );

   return router;
}
