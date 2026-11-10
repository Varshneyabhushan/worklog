import path from "path";

type Input = Record<string, unknown>;

const MCP_ARGUMENTS = ["id", "issueId", "traceId", "query", "url"];
const MCP_ARGUMENT_LENGTH = 40;

const text = (value: unknown): string | null =>
   typeof value === "string" && value.trim() !== "" ? value.trim() : null;

function host(url: string): string {
   try {
      return new URL(url).host;
   } catch {
      return url;
   }
}

function mcpLine(name: string, input: Input): string {
   const [, server, ...tool] = name.split("__");
   const label = `${server} · ${tool.join("__")}`;
   const argument = MCP_ARGUMENTS.map((key) => text(input[key])).find((value) => value !== null);
   return argument ? `${label} ${argument.slice(0, MCP_ARGUMENT_LENGTH)}` : label;
}

type Describer = (input: Input) => string | null;

const from =
   (key: string, line: (value: string) => string): Describer =>
   (input) => {
      const value = text(input[key]);
      return value === null ? null : line(value);
   };

const DESCRIBERS: Record<string, Describer> = {
   // the command itself can carry a token, so it is never shown
   Bash: (input) => text(input.description) ?? "Running a command",
   Task: from("description", (description) => description),
   Agent: from("description", (description) => description),
   Read: from("file_path", (file) => `Reading ${path.basename(file)}`),
   Grep: from("pattern", (pattern) => `Searching for ${pattern}`),
   Glob: from("pattern", (pattern) => `Searching for ${pattern}`),
   WebFetch: from("url", (url) => `Fetching ${host(url)}`),
   WebSearch: from("query", (query) => `Searching the web for ${query}`),
   Skill: from("skill", (skill) => `Using skill ${skill}`),
};

export function describeTool(name: string, input: Input): string {
   if (name.startsWith("mcp__")) return mcpLine(name, input);
   return (Object.hasOwn(DESCRIBERS, name) && DESCRIBERS[name](input)) || name;
}
