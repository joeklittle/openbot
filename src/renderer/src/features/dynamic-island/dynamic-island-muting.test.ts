import type { ScopedAgentEvent } from "@openbot/contracts/ipc";
import { DynamicIslandCoordinator } from "@openbot/team-client/dynamic-island-coordinator";
import {
  createDynamicIslandPresentation,
  type DynamicIslandAgentSource,
  type DynamicIslandPresentationInput,
  type DynamicIslandText,
} from "@openbot/team-client/dynamic-island-presentation";
import { describe, expect, it } from "vitest";

const text: DynamicIslandText = {
  taskWorking: "Working",
  questionHeader: "Question",
  questionText: "Answer",
  optionFallback: (number) => `Option ${number}`,
  takeoverTitle: "Take over",
  takeoverDetail: "Detail",
  failureTitle: "Failed",
  failureDetail: "Failure",
  approvalCommand: "Command",
  approvalFileChange: "File change",
  approvalPermissions: "Permissions",
  errorMessage: (_error, fallback) => fallback,
};

function agent(id: string, name: string): DynamicIslandAgentSource {
  return { id, name, avatarSeed: id, avatarHue: 0, avatarUrl: null, notifications: true };
}

const cat = agent("agent-cat", "Mister Cat");
const historian = agent("agent-historian", "Historian");

function input(overrides: Partial<DynamicIslandPresentationInput>): DynamicIslandPresentationInput {
  return {
    serverId: "local",
    agents: [cat, historian],
    activeTurns: {},
    queues: {},
    unreadReplies: {},
    liveMessages: {},
    pendingPrompts: {},
    pendingApprovals: {},
    failedTurns: {},
    mutedAgentIds: [historian.id],
    ...overrides,
  };
}

function message(id: string, body: string) {
  return { id, author: "agent", body, time: "2026-12-06T18:00:00.000Z", createdAt: "2026-12-06T18:00:00.000Z" };
}

describe("Dynamic Island mute", () => {
  it("does not show a muted agent's work, new message or failed turn", () => {
    const presentation = createDynamicIslandPresentation(
      input({
        activeTurns: { [historian.id]: "turn-1" },
        unreadReplies: { [historian.id]: 1 },
        liveMessages: { [historian.id]: [message("m-1", "Ledger updated")] },
        failedTurns: { [historian.id]: "turn-0" },
      }),
      text,
    );
    expect(presentation.mode).toBe("idle");
  });

  it("still shows the agents the owner listens to", () => {
    const presentation = createDynamicIslandPresentation(
      input({
        activeTurns: { [historian.id]: "turn-1" },
        unreadReplies: { [cat.id]: 2, [historian.id]: 1 },
        liveMessages: { [cat.id]: [message("m-2", "Two items for you")] },
      }),
      text,
    );
    expect(presentation).toMatchObject({ mode: "message", unreadCount: 2, message: { agent: { id: cat.id } } });
  });

  it("still shows a question a muted agent waits on", () => {
    const presentation = createDynamicIslandPresentation(
      input({
        pendingPrompts: {
          [historian.id]: {
            type: "prompt",
            agentId: historian.id,
            requestId: 7,
            threadId: "thread-1",
            turnId: "turn-1",
            questions: [{ id: "q", header: "Which file?", question: "Pick one", isSecret: false, options: null }],
          },
        },
      }),
      text,
    );
    expect(presentation.mode).toBe("question");
  });

  it("keeps the mute when live events reach the coordinator between updates", () => {
    const coordinator = new DynamicIslandCoordinator(() => text);
    coordinator.replaceServer(input({}));
    const event: ScopedAgentEvent = {
      serverId: "local",
      event: {
        type: "conversation",
        snapshot: { agentId: historian.id, threadId: null, activeTurnId: "turn-9", revision: 1, messages: [] },
      },
    };
    coordinator.applyEvent(event, "local");
    expect(coordinator.presentation(["local"]).mode).toBe("idle");
  });
});
