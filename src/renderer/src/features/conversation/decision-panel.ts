import type { DecisionPanel } from "@openbot/contracts/ipc";
import { isDecisionPanelAgentId } from "@openbot/contracts/ipc";

/** The text a decision choice leaves in the composer: it replaces an empty draft, else goes on a new line. */
export function draftWithDecisionReply(draft: string, reply: string): string {
  if (draft.trim() === "") return reply;
  return `${draft.replace(/\s+$/u, "")}\n${reply}`;
}

/** Reads the decision file of an agent, or null when the id is not an agent id, this build has no bridge, or nothing is there. */
export async function readDecisionPanel(agentId: string): Promise<DecisionPanel | null> {
  if (!isDecisionPanelAgentId(agentId)) return null;
  try {
    return await window.openbot.decisionPanel.read(agentId);
  } catch {
    return null;
  }
}
