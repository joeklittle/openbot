export const AUTOMATION_QUIT_PATH = "/v1/app/quit";

export interface QuitControl {
  readonly blockers: () => readonly string[];
  readonly quit: () => void;
}

export interface QuitRouteResult {
  readonly status: 202 | 404 | 405 | 409;
  readonly body:
    | { readonly ok: true; readonly quitting: true }
    | { readonly error: string; readonly reasons?: readonly string[] };
  readonly quit: boolean;
}

export function quitRoute(method: string | undefined, control: QuitControl | undefined): QuitRouteResult {
  if (!control) return { status: 404, body: { error: "not found" }, quit: false };
  if (method !== "POST") return { status: 405, body: { error: "method not allowed" }, quit: false };
  const reasons = control.blockers();
  if (reasons.length > 0) return { status: 409, body: { error: "busy", reasons }, quit: false };
  return { status: 202, body: { ok: true, quitting: true }, quit: true };
}
