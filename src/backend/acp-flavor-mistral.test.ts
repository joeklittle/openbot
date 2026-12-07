import { RequestError } from "@agentclientprotocol/sdk";
import { describe, expect, it } from "vitest";
import { MISTRAL_ACP_FLAVOR } from "./acp-flavor";
import { CONTINUE_CAUSES } from "./agent/turn-lifecycle";

const vibeError = (details: string) => new RequestError(-32603, "Internal error", { details });

describe("Mistral Vibe transient failures", () => {
  it.each([
    ["The model produced no output within 120 seconds", "timeout"],
    ["The model produced no output within 6 seconds", "timeout"],
    ["Server disconnected without sending a response.", "network"],
    ["peer closed connection without sending complete message body (incomplete chunked read)", "network"],
    ["API error occurred: Status 520 Content-Type text/html", "provider_unavailable"],
    ["API error occurred: Status 503. Body: {}", "provider_unavailable"],
    ["API error occurred: Status 504 Content-Type text/html", "provider_unavailable"],
  ])("classifies %j as %s, so a turn that already did work moves to the next backup", (details, cause) => {
    const found = MISTRAL_ACP_FLAVOR.failureCause?.(vibeError(details), "", null);
    expect(found).toBe(cause);
    expect(found != null && CONTINUE_CAUSES.has(found)).toBe(true);
  });

  it("leaves other failures to the shared classifier", () => {
    expect(MISTRAL_ACP_FLAVOR.failureCause?.(vibeError("Invalid tool arguments"), "", null) ?? null).toBeNull();
    expect(MISTRAL_ACP_FLAVOR.failureCause?.("refusal", "", null) ?? null).toBeNull();
  });
});
