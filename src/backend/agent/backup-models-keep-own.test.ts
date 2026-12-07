import type { AgentModelChoice, AgentModelOption } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { requestedBackupModels } from "./model-tools";

// update_profile used to drop a backup equal to the agent's own model (its primary, or the model
// it returns to after a usage limit). Joe's rule: never remove a backup the user asked for.
describe("saving backup models", () => {
  const opencode: AgentModelChoice = { provider: "opencode", model: "opencode-go/deepseek-v4.1-flash" };
  const commandcode: AgentModelChoice = { provider: "commandcode", model: "commandcode/deepseek/deepseek-v4.1-flash" };
  const mistral: AgentModelChoice = { provider: "mistral", model: "deepseek-v4-1-flash-1017" };
  const listed = [opencode, commandcode, mistral].map(
    (choice): AgentModelOption => ({
      provider: choice.provider,
      id: choice.model,
      name: choice.model,
      description: "",
      defaultReasoningEffort: "max",
      supportedReasoningEfforts: ["max"],
    }),
  );
  const save = (order: AgentModelChoice[], own: AgentModelChoice) =>
    requestedBackupModels(
      { automatic: true, order },
      () => listed,
      () => undefined,
      own,
      [],
      null,
    );

  it("keeps a backup equal to the agent's own model", () => {
    expect(save([commandcode, mistral, opencode], opencode)?.order).toEqual([commandcode, mistral, opencode]);
  });

  it("keeps a backup equal to the model the agent is running on", () => {
    expect(save([commandcode, mistral, opencode], commandcode)?.order).toEqual([commandcode, mistral, opencode]);
  });

  it("still drops an exact duplicate within the list", () => {
    expect(save([commandcode, commandcode, opencode], opencode)?.order).toEqual([commandcode, opencode]);
  });
});
