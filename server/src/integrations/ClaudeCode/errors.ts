export class AgentRunFailedError extends Error {
   constructor(message: string) {
      super(message);
      this.name = new.target.name;
   }
}

export class AgentRunCancelledError extends AgentRunFailedError {
   constructor(
      readonly toolCalls: number | null,
      readonly sessionId: string | null,
      readonly durationMs: number,
   ) {
      super("the run was cancelled");
   }
}
