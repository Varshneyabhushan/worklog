import { ACTOR_TYPES, isAgent, ROUTINE, SELF, sameActor, type Actor } from ".";
import { ActorInvariantError } from "./errors";

const AGENT_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,255}$/;

export function assertValidActor(who: Actor): void {
   if (!(ACTOR_TYPES as readonly string[]).includes(who.type)) {
      throw new ActorInvariantError(`unknown actor type "${who.type}"`, "type", who.type);
   }
   if (
      isAgent(who) ? !AGENT_NAME.test(who.name) : !sameActor(who, SELF) && !sameActor(who, ROUTINE)
   ) {
      throw new ActorInvariantError(
         `"${who.type}/${who.name}" is not ${SELF.type}/${SELF.name}, ${ROUTINE.type}/${ROUTINE.name} or an agent`,
         "name",
         who.name,
      );
   }
}
