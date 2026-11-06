import { InvalidInputError } from "../../utils/errors";

export class InvalidDecideReviewInputError extends InvalidInputError {}

import { ConflictError } from "../../utils/errors";

export class TaskNotInReviewError extends ConflictError {
   constructor(readonly id: string) {
      super(`${id} is not in review`);
   }
}

export class NoAgentToReplyToError extends ConflictError {
   constructor(readonly id: string) {
      super(`no agent has worked on ${id}, so there is no one to reply to`);
   }
}
