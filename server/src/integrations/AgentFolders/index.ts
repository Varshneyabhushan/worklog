import fs from "fs";
import path from "path";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import { AGENT_COLORS, type Agent, type AgentType } from "../../entities/actor";
import { assertValidActor } from "../../entities/actor/validation";

export * from "./errors";

export interface AgentCatalog {
   list(): Agent[];
}

export type AgentDirs = Record<AgentType, string>;

/** Agents as Claude Code (`*.md`, YAML frontmatter) and Codex (`*.toml`) define them, read on every call. */
export default class AgentFolders implements AgentCatalog {
   constructor(private readonly dirs: AgentDirs) {}

   list(): Agent[] {
      return [
         ...definitions(this.dirs.claude, ".md").map((text) =>
            toAgent("claude", () => frontmatter(text)),
         ),
         ...definitions(this.dirs.codex, ".toml").map((text) =>
            toAgent("codex", () => parseToml(text)),
         ),
      ]
         .filter((agent): agent is Agent => agent !== null)
         .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
   }
}

function definitions(dir: string, extension: string): string[] {
   let files: string[];
   try {
      files = fs.readdirSync(dir).filter((file) => file.endsWith(extension));
   } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
   }
   return files.map((file) => fs.readFileSync(path.join(dir, file), "utf-8"));
}

function frontmatter(text: string): unknown {
   const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
   if (!match) return null;
   try {
      return parseYaml(match[1]);
   } catch {
      return looseFields(match[1]);
   }
}

// https://code.claude.com/docs/en/sub-agents#supported-frontmatter-fields
const CLAUDE_FIELDS = new Set([
   "name",
   "description",
   "tools",
   "disallowedTools",
   "model",
   "permissionMode",
   "maxTurns",
   "autoCompactWindow",
   "skills",
   "mcpServers",
   "hooks",
   "memory",
   "background",
   "omitClaudeMd",
   "effort",
   "isolation",
   "color",
   "initialPrompt",
   "experimental",
]);

// Claude Code accepts frontmatter that isn't YAML, such as a description with unquoted colons
function looseFields(block: string): Record<string, string> {
   const fields: Record<string, string> = {};
   let key: string | null = null;
   for (const line of block.split(/\r?\n/)) {
      const field = /^([A-Za-z][\w-]*):\s?(.*)$/.exec(line);
      if (field && CLAUDE_FIELDS.has(field[1])) {
         key = field[1];
         fields[key] = field[2];
      } else if (key !== null) {
         fields[key] += `\n${line}`;
      }
   }
   return fields;
}

// like the engines themselves, skip a definition that doesn't parse or lacks a name and description
function toAgent(type: AgentType, parse: () => unknown): Agent | null {
   try {
      const { name, description, color } = (parse() ?? {}) as Record<string, unknown>;
      if (typeof name !== "string" || typeof description !== "string") return null;
      assertValidActor({ type, name });
      const known = typeof color === "string" && AGENT_COLORS.includes(color);
      return { type, name, description, color: known ? color : null };
   } catch {
      return null;
   }
}
