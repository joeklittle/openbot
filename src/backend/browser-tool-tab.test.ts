import type { BrowserEnvironment, BrowserTab } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { agentToolTab } from "./browser-tool-tab";

const fill: BrowserEnvironment = {
  viewport: { mode: "fill", width: 1312, height: 905, deviceScaleFactor: 1, preset: null },
  colorScheme: "system",
  reducedMotion: false,
};
const plain: BrowserTab = {
  id: "tab-1",
  title: "Example",
  url: "https://example.com/",
  loading: false,
  ownerThreadId: "thread-1",
  ownerAgentId: "agent-1",
  environment: fill,
  recording: false,
  diagnosticErrorCount: 0,
  canGoBack: false,
  canGoForward: false,
};

describe("agentToolTab", () => {
  it("sends only the id, title, url and chat for a tab at its defaults", () => {
    expect(agentToolTab({ ...plain, chat: "this chat" })).toEqual({
      id: "tab-1",
      title: "Example",
      url: "https://example.com/",
      chat: "this chat",
    });
  });

  it("keeps each field that is not at its default", () => {
    const environment: BrowserEnvironment = {
      viewport: { mode: "custom", width: 390, height: 844, deviceScaleFactor: 3, preset: "mobile" },
      colorScheme: "dark",
      reducedMotion: true,
    };
    const tab = {
      ...plain,
      chat: "main chat",
      otherChatWorking: true as const,
      loading: true,
      environment,
      recording: true,
      diagnosticErrorCount: 2,
      canGoBack: true,
      canGoForward: true,
      openerTabId: "tab-0",
      httpSignIn: { origin: "https://example.com", refused: true as const },
    };
    const { ownerThreadId: _thread, ownerAgentId: _agent, ...expected } = tab;
    expect(agentToolTab(tab)).toEqual(expected);
  });

  it("keeps a dark color scheme in a fill viewport", () => {
    const environment: BrowserEnvironment = { ...fill, colorScheme: "dark" };
    expect(agentToolTab({ ...plain, environment, chat: "this chat" }).environment).toEqual(environment);
  });
});
