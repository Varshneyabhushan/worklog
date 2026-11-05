import type { Actor } from "../../entities/actor";
import { NotFoundError } from "../../utils/errors";

export class AgentNotFoundError extends NotFoundError {
   constructor(agent: Actor) {
      super(`no ${agent.type} agent named "${agent.name}" in the agents folder`);
   }
}
