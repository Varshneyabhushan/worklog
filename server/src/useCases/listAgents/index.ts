import type { Agent } from "../../entities/actor";
import type { AgentCatalog } from "../../integrations/AgentFolders";
import { parseInput } from "../shared/parseInput";
import { InvalidListAgentsInputError } from "./errors";
import { ListAgentsSchema } from "./schema";

export default class ListAgentsUseCase {
   constructor(private readonly agents: AgentCatalog) {}

   async execute(input: unknown = {}): Promise<Agent[]> {
      parseInput(ListAgentsSchema, input, InvalidListAgentsInputError);
      return this.agents.list();
   }
}
