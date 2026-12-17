import { RequestError } from "@agentclientprotocol/sdk";
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { retryWhileSettingsFileBusy } from "./acp-configuration";
import { MISTRAL_ACP_FLAVOR } from "./acp-flavor";
import { CONTINUE_CAUSES } from "./agent/turn-lifecycle";
import { providerCall } from "./provider-client-effects";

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

describe("Mistral Vibe settings file", () => {
  const busy = () => vibeError("Layer 'user-toml': cannot read config file at C:\\Users\\someone\\.vibe\\config.toml");
  const open = (failures: number, error: () => Error) => {
    let calls = 0;
    const request = providerCall(async () => {
      calls += 1;
      if (calls <= failures) throw error();
      return "opened";
    });
    return Effect.runPromiseExit(retryWhileSettingsFileBusy(request, MISTRAL_ACP_FLAVOR.settingsFileBusy)).then(
      (exit) => ({ exit, calls }),
    );
  };

  it("opens the session again while another session replaces the file", async () => {
    const { exit, calls } = await open(2, busy);
    expect(Exit.isSuccess(exit)).toBe(true);
    expect(calls).toBe(3);
  });

  it("does not repeat any other failure", async () => {
    const { exit, calls } = await open(1, () => vibeError("Session not found"));
    expect(Exit.isFailure(exit)).toBe(true);
    expect(calls).toBe(1);
  });

  it("repeats a refused setting change too", () => {
    expect(MISTRAL_ACP_FLAVOR.configConflict?.(busy())).toBe(true);
    expect(MISTRAL_ACP_FLAVOR.configConflict?.(vibeError("Invalid params"))).toBe(false);
  });
});
