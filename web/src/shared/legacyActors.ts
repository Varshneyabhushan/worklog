// Delete when the agents work lands and types.ts carries Actor objects.
const actorTypes = ["user", "system", "claude", "codex"];

function asLegacy(value: object): string | null {
   const keys = Object.keys(value);
   if (keys.length !== 2 || !keys.includes("type") || !keys.includes("name")) return null;
   const { type, name } = value as { type: unknown; name: unknown };
   if (typeof type !== "string" || typeof name !== "string" || !actorTypes.includes(type))
      return null;
   if (type === "user") return "self";
   return type === "system" ? name : `${type}/${name}`;
}

export function withLegacyActors<T>(value: T): T {
   if (Array.isArray(value)) return value.map(withLegacyActors) as T;
   if (typeof value !== "object" || value === null) return value;
   const actor = asLegacy(value);
   if (actor !== null) return actor as T;
   return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withLegacyActors(item)]),
   ) as T;
}
