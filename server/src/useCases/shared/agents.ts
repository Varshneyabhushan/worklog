import { isAgent, sameActor, type Actor } from "../../entities/actor";
import { AgentNotFoundError, type AgentCatalog } from "../../integrations/AgentFolders";

/** An agent can be assigned work only while its definition is in the agents folder. */
export function assertAgentExists(agents: AgentCatalog, who: Actor | undefined): void {
   if (who === undefined || !isAgent(who)) return;
   if (!agents.list().some((agent) => sameActor(agent, who))) throw new AgentNotFoundError(who);
}
