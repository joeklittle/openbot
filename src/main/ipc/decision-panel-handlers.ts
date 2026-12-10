import { readDecisionPanel } from "../decision-panel";
import { type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";

function parseDecisionPanelAgentId(value: unknown): string {
  if (typeof value !== "string" || value.length > 200) throw new Error("An agent ID is required.");
  return value;
}

export function decisionPanelIpcHandlers(): Pick<IpcGroupHandlers, "decisionPanel"> {
  return {
    decisionPanel: {
      read: payloadHandler(parseDecisionPanelAgentId, (agentId) => readDecisionPanel(agentId)),
    },
  };
}
