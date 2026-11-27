import { z } from "zod";
import { ACTOR_TYPES, ROUTINE, SELF } from "../../entities/actor";
import {
   LINK_KINDS,
   PRIORITIES,
   TASK_STATUSES,
   isTicketId,
   normalizeTag,
} from "../../entities/task";
import { isLocalDate } from "../../utils/dates";

export const TaskIdSchema = z.string().trim().toUpperCase().min(1);
export const NewTaskIdSchema = TaskIdSchema.refine(isTicketId, {
   message: "a ticket id such as FDE-561; W- ids are given by the worklog",
});
export const StatusSchema = z.enum(TASK_STATUSES);
export const PrioritySchema = z.enum(PRIORITIES);
const AUTHORS = { self: SELF, routine: ROUTINE };
const AuthorNameSchema = z.enum(["self", "routine"]);
// the MCP SDK hands a use case arguments it has already parsed, so an actor may arrive in either form
export const authorSchema = (fallback: keyof typeof AUTHORS) =>
   z
      .union([
         AuthorNameSchema,
         z.object({ type: z.enum(["user", "system"]), name: AuthorNameSchema }),
      ])
      .default(fallback)
      .transform((by) => AUTHORS[typeof by === "string" ? by : by.name]);
export const ActorSchema = authorSchema("self");
const ActorObjectSchema = z.object({ type: z.enum(ACTOR_TYPES), name: z.string().trim().min(1) });
/** `{ type, name }`, or the same written `type/name`; `self` is the user. */
export const ActorRefSchema = z.union([
   ActorObjectSchema,
   z
      .string()
      .transform((ref) => {
         if (ref === SELF.name) return SELF;
         const slash = ref.indexOf("/");
         return { type: ref.slice(0, slash), name: ref.slice(slash + 1) };
      })
      .pipe(ActorObjectSchema),
]);
export const LocalDateSchema = z
   .string()
   .refine(isLocalDate, { error: "expected a real date as YYYY-MM-DD" });
export const InstantSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
export const TagsSchema = z
   .array(z.string())
   .transform((tags) => [...new Set(tags.map(normalizeTag))]);
// An MCP client sometimes sends the text "null" when it means to clear a field.
export const ClearableTextSchema = z
   .string()
   .refine((value) => value.trim() !== "null", { error: 'to clear it, send null, not "null"' })
   .nullable();
export const LinkSchema = z.object({
   kind: z.enum(LINK_KINDS),
   url: z.string(),
   label: ClearableTextSchema.default(null),
});
export const LinksSchema = z.array(LinkSchema);
