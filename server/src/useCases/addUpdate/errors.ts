import { ConflictError, InvalidInputError } from "../../utils/errors";

export class InvalidAddUpdateInputError extends InvalidInputError {}

export class AgentMentionError extends InvalidInputError {}

export class AgentMentionConflictError extends ConflictError {}
