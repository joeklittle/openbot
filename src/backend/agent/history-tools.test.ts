import { describe, expect, it } from "vitest";
import { decodeCursor, historyAnswerEntry, historyCursor, historyCursorThread } from "./history-tools";

const thread = "openbot-thread-6f1c2b9e-4d1a-4c55-9a51-3f0e7d2c8b10";
const message = "4b7e9d21-0c3f-4a8e-b6d2-91f5a0c7e3d4";
const reset = "a2c4e6f8-1b3d-4f5a-8c7e-9d0b2f4a6c8e";

describe("history cursor", () => {
  it("is shorter than the old cursor and keeps the thread for routing", () => {
    const old = Buffer.from(
      JSON.stringify({
        version: 1,
        threadId: thread,
        resetMessageId: reset,
        anchorMessageId: message,
        query: "deploy",
      }),
    ).toString("base64url");
    const cursor = historyCursor(thread, message, reset, "deploy");
    expect(cursor.length).toBeLessThan(old.length * 0.6);
    expect(historyCursorThread(cursor)).toBe(thread);
    expect(decodeCursor(cursor).anchorMessageId).toBe(message);
  });

  it("refuses the cursor for another query or after a new chat", () => {
    const cursor = decodeCursor(historyCursor(thread, message, reset, "deploy"));
    expect(cursor.matches(reset, "deploy")).toBe(true);
    expect(cursor.matches(reset, "build")).toBe(false);
    expect(cursor.matches(null, "deploy")).toBe(false);
  });

  it("still reads a cursor in the old form", () => {
    const old = Buffer.from(
      JSON.stringify({ version: 1, threadId: thread, resetMessageId: null, anchorMessageId: message, query: null }),
    ).toString("base64url");
    const cursor = decodeCursor(old);
    expect(historyCursorThread(old)).toBe(thread);
    expect(cursor.matches(null, null)).toBe(true);
    expect(cursor.matches(null, "deploy")).toBe(false);
    expect(cursor.query).toBeNull();
    expect(decodeCursor(historyCursor(thread, message, null, null)).query).toBeUndefined();
  });
});

describe("history answer entry", () => {
  const base = {
    messageId: message,
    author: "user",
    createdAt: "2026-12-05T10:00:00.000Z",
    text: "Hello",
    offset: 0,
    nextOffset: null,
    totalCharacters: 5,
    attachments: [],
  };

  it("leaves out the fields of a whole message at their defaults", () => {
    expect(historyAnswerEntry(base)).toEqual({
      messageId: message,
      author: "user",
      createdAt: "2026-12-05T10:00:00.000Z",
      text: "Hello",
    });
  });

  it("keeps the position fields of a cut message and its attachments", () => {
    const attachments = [{ id: "file-1", name: "a.pdf", mimeType: "application/pdf", size: 10 }];
    expect(
      historyAnswerEntry({
        ...base,
        offset: 100,
        nextOffset: 200,
        totalCharacters: 900,
        attachments,
        workSteps: "steps",
        workStepsOffset: 0,
        nextWorkStepsOffset: 4000,
      }),
    ).toEqual({
      messageId: message,
      author: "user",
      createdAt: "2026-12-05T10:00:00.000Z",
      text: "Hello",
      offset: 100,
      nextOffset: 200,
      totalCharacters: 900,
      attachments,
      workSteps: "steps",
      nextWorkStepsOffset: 4000,
    });
  });
});
