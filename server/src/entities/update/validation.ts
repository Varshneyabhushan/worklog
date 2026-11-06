import { assertValidActor } from "../actor/validation";
import { UPDATE_KINDS, type UpdateProps } from ".";
import { UpdateInvariantError } from "./errors";

export const MAX_UPDATE_BODY = 20_000;

export function assertValidBody(body: string): void {
   if (body.trim() === "") throw new UpdateInvariantError("an update needs a body", "body", body);
   if (body.length > MAX_UPDATE_BODY) {
      throw new UpdateInvariantError(
         `an update is at most ${MAX_UPDATE_BODY} characters`,
         "body",
         body.length,
      );
   }
}

export function assertValidKind(kind: string): void {
   if (!(UPDATE_KINDS as readonly string[]).includes(kind)) {
      throw new UpdateInvariantError(`unknown kind "${kind}"`, "kind", kind);
   }
}

export function assertValidUpdate(update: UpdateProps): void {
   assertValidBody(update.body);
   assertValidActor(update.by);
   assertValidKind(update.kind);
}
