import { InvariantError, NotFoundError } from "../../utils/errors";

export class BriefInvariantError extends InvariantError {}

export class BriefItemNotFoundError extends NotFoundError {
   constructor(
      readonly date: string,
      readonly itemId: string,
   ) {
      super(`the brief of ${date} has no item "${itemId}"`);
   }
}
