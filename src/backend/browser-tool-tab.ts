import type { BrowserEnvironment, BrowserTab } from "@openbot/contracts/ipc";

export type ToolTab = BrowserTab & { chat: string; otherChatWorking?: true };

type AgentToolTab = Pick<BrowserTab, "id" | "title" | "url"> &
  Partial<
    Pick<
      BrowserTab,
      | "loading"
      | "environment"
      | "recording"
      | "diagnosticErrorCount"
      | "canGoBack"
      | "canGoForward"
      | "openerTabId"
      | "popupFailure"
      | "permissionRequest"
      | "httpSignIn"
      | "userControl"
    >
  > & { chat: string; otherChatWorking?: true };

function isDefaultEnvironment(environment: BrowserEnvironment): boolean {
  return (
    environment.viewport.mode === "fill" &&
    environment.viewport.deviceScaleFactor === 1 &&
    environment.viewport.preset === null &&
    environment.colorScheme === "system" &&
    !environment.reducedMotion
  );
}

export function agentToolTab(tab: ToolTab): AgentToolTab {
  return {
    id: tab.id,
    title: tab.title,
    url: tab.url,
    chat: tab.chat,
    ...(tab.otherChatWorking ? { otherChatWorking: true as const } : {}),
    ...(tab.loading ? { loading: true } : {}),
    ...(tab.environment && !isDefaultEnvironment(tab.environment) ? { environment: tab.environment } : {}),
    ...(tab.recording ? { recording: tab.recording } : {}),
    ...((tab.diagnosticErrorCount ?? 0) > 0 ? { diagnosticErrorCount: tab.diagnosticErrorCount } : {}),
    ...(tab.canGoBack ? { canGoBack: true } : {}),
    ...(tab.canGoForward ? { canGoForward: true } : {}),
    ...(tab.openerTabId ? { openerTabId: tab.openerTabId } : {}),
    ...(tab.popupFailure ? { popupFailure: tab.popupFailure } : {}),
    ...(tab.permissionRequest ? { permissionRequest: tab.permissionRequest } : {}),
    ...(tab.httpSignIn ? { httpSignIn: tab.httpSignIn } : {}),
    ...(tab.userControl ? { userControl: true as const } : {}),
  };
}
