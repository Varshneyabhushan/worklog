import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import AgentFolders from "../../src/integrations/AgentFolders";

function folders(files: Record<string, string>) {
   const root = fs.mkdtempSync(path.join(os.tmpdir(), "worklog-agents-"));
   for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      fs.writeFileSync(path.join(root, name), text);
   }
   return new AgentFolders({ claude: path.join(root, "claude"), codex: path.join(root, "codex") });
}

describe("AgentFolders", () => {
   it("reads Claude Code and Codex agents, sorted by type then name", () => {
      const agents = folders({
         "claude/investigator.md": [
            "---",
            "name: fde-investigator",
            "description: |",
            "  Investigates a vague FDE ticket.",
            "color: cyan",
            "---",
            "Use the fde-ticket-triage skill.",
         ].join("\n"),
         "claude/notes.txt": "not an agent",
         "codex/explorer.toml": [
            'name = "pr_explorer"',
            'description = "Reads a PR."',
            'developer_instructions = "Explore."',
         ].join("\n"),
      });

      expect(agents.list()).toEqual([
         {
            type: "claude",
            name: "fde-investigator",
            description: "Investigates a vague FDE ticket.\n",
            color: "cyan",
         },
         { type: "codex", name: "pr_explorer", description: "Reads a PR.", color: null },
      ]);
   });

   it("reads frontmatter that isn't YAML, as Claude Code does", () => {
      const agents = folders({
         "claude/prompt-engineer.md": [
            "---",
            "name: prompt-engineer",
            "description: Use this agent for prompts. This includes: designing new prompts.",
            "Examples:",
            "- <example>",
            "tools: Bash, Edit",
            "---",
         ].join("\n"),
      });

      expect(agents.list()).toEqual([
         {
            type: "claude",
            name: "prompt-engineer",
            description:
               "Use this agent for prompts. This includes: designing new prompts.\nExamples:\n- <example>",
            color: null,
         },
      ]);
   });

   it("skips definitions that don't parse or lack a name or description, and missing folders", () => {
      const agents = folders({
         "claude/broken.md": "---\nname: [unclosed\n---\n",
         "claude/nameless.md": "---\ndescription: no name\n---\n",
         "claude/spaced.md": "---\nname: Claude Code\ndescription: bad name\n---\n",
         "claude/plain.md": "no frontmatter",
         "claude/odd-colour.md": "---\nname: odd\ndescription: d\ncolor: teal\n---\n",
      });

      expect(agents.list()).toEqual([
         { type: "claude", name: "odd", description: "d", color: null },
      ]);
   });
});
