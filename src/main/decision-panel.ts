import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DECISION_PANEL_MAX_BYTES,
  type DecisionPanel,
  isDecisionPanelAgentId,
  sanitizeDecisionPanel,
} from "@openbot/contracts/ipc";

export function decisionPanelDirectory(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  const configured = env.OPENBOT_DECISION_PANEL_DIR?.trim();
  return configured ? configured : join(home, "OpenBot", "Shared", "decision-panel");
}

/**
 * Reads one agent's decision file fresh from disk. Answers null for a bad agent id, a missing,
 * oversized or unreadable file, bad JSON, or an unknown version. Never throws.
 */
export async function readDecisionPanel(
  agentId: unknown,
  directory: string = decisionPanelDirectory(),
): Promise<DecisionPanel | null> {
  if (!isDecisionPanelAgentId(agentId)) return null;
  try {
    const handle = await open(join(directory, `${agentId}.json`), "r");
    try {
      const { buffer, bytesRead } = await handle.read(
        Buffer.alloc(DECISION_PANEL_MAX_BYTES + 1),
        0,
        DECISION_PANEL_MAX_BYTES + 1,
        0,
      );
      if (bytesRead > DECISION_PANEL_MAX_BYTES) return null;
      const raw = buffer.toString("utf8", 0, bytesRead).replace(/^﻿/u, "");
      return sanitizeDecisionPanel(JSON.parse(raw));
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
