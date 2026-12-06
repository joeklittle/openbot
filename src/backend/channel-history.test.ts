import type { Channel, ChannelMessage, ChannelTask } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { boundedHistoryPage } from "./channel-history";

const channel: Channel = {
  id: "channel-1",
  name: "release",
  title: "Release",
  instructions: "Ship the release on Friday. ".repeat(20),
  members: [],
  leadAgentId: null,
  archived: false,
  revision: 4,
  createdAt: "2026-12-01T10:00:00.000Z",
};

function message(id: string, sequence: number, fields: Partial<ChannelMessage> = {}): ChannelMessage {
  return {
    id,
    channelId: channel.id,
    sequence,
    author: { kind: "agent", id: "agent-ada", name: "Ada" },
    taskId: null,
    superseded: false,
    message: {
      id,
      author: "assistant",
      text: `Message ${sequence}`,
      createdAt: "2026-12-05T10:00:00.000Z",
      status: "completed",
      replyToMessageId: null,
      attachments: [],
    },
    ...fields,
  };
}

const task: ChannelTask = {
  id: "task-1",
  channelId: channel.id,
  parentTaskId: null,
  rootTaskId: "task-1",
  ownerAgentId: "agent-ada",
  requestMessageId: "m-1",
  instruction: "Plan the release checklist.",
  attachmentDraftIds: [],
  expectedResult: "A checklist.",
  sourceMessageIds: ["m-1"],
  dependencies: [],
  resources: [],
  state: "running",
  revision: 2,
  assignmentCount: 1,
  error: null,
};

describe("channel_history page", () => {
  it("sends each message once, without the channel copy or default fields", () => {
    const page = boundedHistoryPage({
      channel,
      messages: [message("m-1", 1, { taskId: "task-1" }), message("m-2", 2, { superseded: true })],
      tasks: [task],
      olderCursor: null,
      throughSequence: 2,
    });
    expect(page.channel).toEqual({ id: "channel-1", name: "release" });
    expect(page.messages).toEqual([
      {
        id: "m-1",
        sequence: 1,
        author: { kind: "agent", id: "agent-ada", name: "Ada" },
        taskId: "task-1",
        message: { text: "Message 1", createdAt: "2026-12-05T10:00:00.000Z" },
      },
      {
        id: "m-2",
        sequence: 2,
        author: { kind: "agent", id: "agent-ada", name: "Ada" },
        superseded: true,
        message: { text: "Message 2", createdAt: "2026-12-05T10:00:00.000Z" },
      },
    ]);
    expect(page.tasks).toEqual([
      {
        id: "task-1",
        rootTaskId: "task-1",
        ownerAgentId: "agent-ada",
        requestMessageId: "m-1",
        instruction: "Plan the release checklist.",
        expectedResult: "A checklist.",
        sourceMessageIds: ["m-1"],
        state: "running",
        revision: 2,
        assignmentCount: 1,
      },
    ]);
  });

  it("keeps fields that are not at their default value", () => {
    const failed = message("m-3", 3, {
      message: {
        id: "m-3",
        author: "assistant",
        text: "It broke.",
        createdAt: "2026-12-05T10:00:00.000Z",
        status: "failed",
        replyToMessageId: "m-1",
        attachments: [
          {
            id: "file-1",
            name: "log.txt",
            mimeType: "text/plain",
            size: 10,
            kind: "file",
            previewKind: "none",
            previewUrl: null,
          },
        ],
      },
    });
    const page = boundedHistoryPage({ channel, messages: [failed], tasks: [], olderCursor: 0, throughSequence: 3 });
    expect(page.messages[0]?.message).toMatchObject({
      status: "failed",
      replyToMessageId: "m-1",
      attachments: [{ id: "file-1" }],
    });
  });
});
