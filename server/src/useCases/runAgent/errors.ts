import { ConflictError, InvalidInputError } from "../../utils/errors";

export class InvalidRunAgentInputError extends InvalidInputError {}

export class TaskNotRunnableError extends ConflictError {}
