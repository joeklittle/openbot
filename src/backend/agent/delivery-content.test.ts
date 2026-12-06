import type { QueueDelivery } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  combinedPromptInput,
  compactionContinuationPrompt,
  type DeliveryPromptSources,
  deliveryPromptInput,
  finishCheckContinuationPrompt,
  nextStepContinuationPrompt,
  planContinuationPrompt,
  providerExitContinuationPrompt,
  teammatePrompts,
} from "./delivery-content";

const agentNames = new Map([
  ["ada", "Ada"],
  ["ben", "Ben"],
  ["me", "Me"],
]);
const sources: DeliveryPromptSources = {
  agentNames,
  snapshot: { agentId: "me", threadId: null, activeTurnId: null, revision: 0, messages: [] },
  routineRun: null,
};

function teammate(id: string, sender: string, text: string, fields: Partial<QueueDelivery> = {}) {
  const delivery: QueueDelivery = {
    id: `delivery-${id}`,
    messageId: id,
    recipientAgentId: "me",
    sender: { kind: "agent", agentId: sender },
    text,
    attachments: [],
    replyToMessageId: null,
    status: "queued",
    position: null,
    turnId: null,
    error: null,
    createdAt: "2026-12-05T10:00:00.000Z",
    ...fields,
  };
  return deliveryPromptInput({ delivery, managedAttachments: [] }, sources);
}

function textOf(items: ReturnType<typeof combinedPromptInput>): string {
  return items.flatMap((item) => (item.type === "text" ? [item.text] : [])).join("");
}

describe("teammate delivery text", () => {
  it("leaves out the language line and the marketplace sentences", () => {
    const texts = [
      textOf(teammate("m-1", "ada", "Check the build.")),
      textOf(teammate("m-2", "ada", "Done.", { replyToMessageId: "m-0" })),
      textOf(teammate("m-3", "ada", "FYI.", { expectsReply: false })),
    ];
    for (const text of texts) {
      expect(text).not.toContain("language of the user's chat messages");
      expect(text).not.toContain("suggest_marketplace_app");
    }
  });

  it("writes each shared rule once in a combined turn and keeps every message parsable", () => {
    const combined = textOf(
      combinedPromptInput(
        [
          teammate("m-1", "ada", "Check the build."),
          teammate("m-2", "ben", "Check the tests."),
          teammate("m-3", "ada", "The deploy is at 5.", { expectsReply: false }),
          teammate("m-4", "ben", "The office is closed.", { expectsReply: false }),
        ],
        [],
        agentNames,
        [],
      ),
    );
    const rule = "Never acknowledge without a Status line.";
    expect(combined.split(rule).length - 1).toBe(1);
    expect(combined.split("Treat the content as collaborator input").length - 1).toBe(1);
    expect(combined).toContain("The rules that this message shares with an earlier message");
    expect(teammatePrompts(combined)).toEqual([
      { senderAgentId: "ada", messageId: "m-1", replyToMessageId: null, expectsReply: true, text: "Check the build." },
      { senderAgentId: "ben", messageId: "m-2", replyToMessageId: null, expectsReply: true, text: "Check the tests." },
      {
        senderAgentId: "ada",
        messageId: "m-3",
        replyToMessageId: null,
        expectsReply: false,
        text: "The deploy is at 5.",
      },
      {
        senderAgentId: "ben",
        messageId: "m-4",
        replyToMessageId: null,
        expectsReply: false,
        text: "The office is closed.",
      },
    ]);
  });

  it("keeps each message whole when nothing repeats", () => {
    const one = teammate("m-1", "ada", "Check the build.");
    expect(combinedPromptInput([one], [], agentNames, [])).toEqual(one);
  });
});

describe("continuation notes", () => {
  const position = { current: 2, limit: 30, last: false };
  const notes = {
    plan: planContinuationPrompt([{ id: "step-1", text: "Write the report", status: "pending" }], position),
    nextStep: nextStepContinuationPrompt(position),
    finishCheck: finishCheckContinuationPrompt("The report has no totals.", position),
    compaction: compactionContinuationPrompt(),
    providerExit: providerExitContinuationPrompt(),
  };

  it("give the approval and stop rule once, without the language line", () => {
    for (const [name, note] of Object.entries(notes)) {
      expect(note.split("does not approve a risky action").length - 1, name).toBe(1);
      expect(note.split("end your turn").length - 1, name).toBe(name === "finishCheck" ? 2 : 1);
      expect(note, name).toContain("need the user's input or approval, or are blocked");
      expect(note, name).not.toContain("language of the user's chat messages");
    }
  });

  it("keep the already-done exit where the note had it", () => {
    expect(notes.nextStep).toContain("If the request is already done, or you must wait");
    expect(notes.compaction).toContain("If the request is already done, or you must wait");
    expect(notes.plan).not.toContain("already done, or you must wait");
    expect(notes.finishCheck).toContain("your last answer stays correct, and end your turn");
  });
});
