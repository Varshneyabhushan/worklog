import { NotFoundError } from "../../utils/errors";

export class BriefNotFoundError extends NotFoundError {
   constructor(readonly date: string | null) {
      super(date ? `no brief for ${date}` : "no brief saved yet");
   }
}
