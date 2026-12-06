import { describe, expect, it } from "vitest";
import { isTurnContextBlock, withoutTurnContext } from "./developer-instructions";
import { developerInstructionsUpdate } from "./instructions-update";

const rules = Array.from({ length: 40 }, (_, index) => `Rule ${index + 1}: check each fact before you answer.`);
const profile = ["Your user-configured profile:", "<agent_profile>", "Name: Ada", "Role: editor", "</agent_profile>"];
const base = [...rules, ...profile].join("\n");

describe("developerInstructionsUpdate", () => {
  it("gives no update when nothing changed", () => {
    expect(developerInstructionsUpdate(base, base)).toBeNull();
  });

  it("gives only the changed line", () => {
    const changed = base.replace("Rule 3: check each fact before you answer.", "Rule 3: answer in Polish.");
    const update = developerInstructionsUpdate(base, changed) ?? "";
    expect(update).toContain("Rule 3: answer in Polish.");
    expect(update).toContain("Rule 3: check each fact before you answer.");
    expect(update).not.toContain("Rule 4:");
  });

  it("keeps a tagged block whole", () => {
    const changed = base.replace("Role: editor", "Role: reviewer");
    const update = developerInstructionsUpdate(base, changed) ?? "";
    expect(update).toContain("<agent_profile>\nName: Ada\nRole: reviewer\n</agent_profile>");
    expect(update).toContain("<agent_profile>\nName: Ada\nRole: editor\n</agent_profile>");
  });

  it("gives no update when most of the text changed", () => {
    expect(developerInstructionsUpdate(base, rules.map((rule) => `${rule} Also be brief.`).join("\n"))).toBeNull();
  });

  it("is a turn context block that a replay hides", () => {
    const update = developerInstructionsUpdate(base, base.replace("Rule 1:", "Rule one:")) ?? "";
    expect(isTurnContextBlock(update)).toBe(true);
    expect(withoutTurnContext(`${update}\nhello`)).toBe("hello");
  });
});
