import { join } from "node:path";
import { type AgentSummary, DEFAULT_AGENT_DEFAULTS } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import type { HomeSkill } from "../home-skills";
import { developerInstructions } from "./developer-instructions";

const root = join("/home/user", ".agents", "skills");
const agent: AgentSummary = {
  id: "agent-1",
  name: "Tester",
  title: "",
  description: "",
  notifications: false,
  provider: "antigravity",
  model: "gemini-3-pro",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: "/home/user/work",
  preview: "",
  updatedAt: null,
  avatarSeed: "agent-1",
  avatarHue: null,
  avatarUrl: null,
};

function skill(slug: string, description: string, directory = join(root, slug)): HomeSkill {
  return { slug, description, directory, file: join(directory, "SKILL.md") };
}

function instructions(homeSkills: HomeSkill[]): string {
  return developerInstructions(agent, "/home/user/shared", [], "/home/user/automation", DEFAULT_AGENT_DEFAULTS, {
    homeSkills,
  });
}

describe("home skill list", () => {
  it("gives the skills folder once and no path on each skill line", () => {
    const text = instructions([skill("zeta-skill", "Answers with zeta."), skill("alpha-skill", "Answers with alpha.")]);
    expect(text).toContain(`The file of a skill is ${join(root, "<name>", "SKILL.md")}.`);
    expect(text).toMatch(/^- zeta-skill: Answers with zeta\.$/mu);
    expect(text).toMatch(/^- alpha-skill: Answers with alpha\.$/mu);
    expect(text.split(join(root, "zeta-skill")).length - 1).toBe(0);
  });

  it("keeps the path of a skill that is in another folder", () => {
    const other = skill("beta-skill", "Answers with beta.", join("/srv/skills", "beta-skill"));
    const text = instructions([skill("zeta-skill", "Answers with zeta."), other]);
    expect(text).toContain(`- beta-skill: Answers with beta. (${other.file})`);
  });
});
