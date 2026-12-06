import { describe, expect, it } from "vitest";
import { MCP_RESULT_TEXT_LIMIT } from "../model-text-limit";
import { mcpToolCallResponse } from "./mcp-tools";

function texts(answer: Parameters<typeof mcpToolCallResponse>[0]): string[] {
  return mcpToolCallResponse(answer).contentItems.flatMap((item) => (item.type === "inputText" ? [item.text] : []));
}

describe("mcpToolCallResponse", () => {
  it("keeps a short text whole", () => {
    expect(texts({ content: [{ type: "text", text: "ok" }] })).toEqual(["ok"]);
  });

  it("cuts a long text and tells the agent how to read more", () => {
    const [text] = texts({ content: [{ type: "text", text: "a".repeat(MCP_RESULT_TEXT_LIMIT + 5_000) }] });
    expect(text?.length).toBeLessThan(MCP_RESULT_TEXT_LIMIT + 400);
    expect(text).toContain(`you got the first ${MCP_RESULT_TEXT_LIMIT} of ${MCP_RESULT_TEXT_LIMIT + 5_000} characters`);
    expect(text).toContain("pagination or filter arguments");
    expect(text).not.toContain("clone the repository");
  });

  it("sends the size of audio and blob data, not the base64 text", () => {
    const data = Buffer.alloc(30_000, 7).toString("base64");
    const [audio, blob, resourceText] = texts({
      content: [
        { type: "audio", data, mimeType: "audio/wav" },
        { type: "resource", resource: { uri: "file:///a.bin", mimeType: "application/octet-stream", blob: data } },
        { type: "resource", resource: { uri: "file:///a.txt", text: "hello" } },
      ],
    });
    expect(JSON.parse(audio ?? "")).toEqual({ type: "audio", mimeType: "audio/wav", bytes: 30_000 });
    expect(JSON.parse(blob ?? "").resource).toEqual({
      uri: "file:///a.bin",
      mimeType: "application/octet-stream",
      bytes: 30_000,
    });
    expect(resourceText).toContain("hello");
  });

  it("keeps images as images", () => {
    expect(
      mcpToolCallResponse({ content: [{ type: "image", data: "AAAA", mimeType: "image/png" }] }).contentItems,
    ).toEqual([{ type: "inputImage", imageUrl: "data:image/png;base64,AAAA" }]);
  });
});
